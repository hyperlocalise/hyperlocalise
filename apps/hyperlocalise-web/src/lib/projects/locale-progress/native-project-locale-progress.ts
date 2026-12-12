/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { and, eq, inArray } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import {
  pluralCategoriesByLocale,
  pluralFormApplies,
} from "@/lib/projects/files/target-plural-form-entries";
import { excludeMarkdownCalloutFenceKeys } from "@/lib/projects/translations/project-translation-service";
import { countSourceWords } from "@/lib/reporting/word-analysis";

import { buildLocaleProgressRow, type ProjectLocaleProgressRow } from "./project-locale-progress";

function whitespaceWordCount(sourceText: string) {
  const trimmed = sourceText.trim();
  if (!trimmed) {
    return 0;
  }

  return trimmed.split(/\s+/).length;
}

export function countNativeSourceWords(sourceText: string, sourceLocale: string) {
  const trimmed = sourceText.trim();
  if (!trimmed) {
    return 0;
  }

  return countSourceWords(trimmed, sourceLocale) ?? whitespaceWordCount(trimmed);
}

function toIsoTimestamp(value: Date | string | null | undefined) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Whether a stored translation counts as translated: it has visible text and was not rejected.
 * Rejecting keeps the text, but downloads leave rejected translations out. Matches go-svc.
 */
export function isTranslatedNativeTranslation(translation: { text: string; status: string }) {
  return translation.status !== "rejected" && translation.text.trim() !== "";
}

type NativeLocaleStats = {
  translatedPhrases: number;
  approvedPhrases: number;
  translatedWords: number;
  approvedWords: number;
  lastActivityAt: Date | string | null;
};

/**
 * Progress per configured target locale on one branch (the default branch unless `branchName` is
 * given). Creating a branch copies keys and translations, so counting every branch would double the
 * totals. Locales the project no longer targets are left out.
 */
export async function listNativeProjectLocaleProgress(input: {
  organizationId: string;
  projectId: string;
  sourceLocale?: string | null;
  targetLocales: readonly string[];
  branchName?: string | null;
}): Promise<ProjectLocaleProgressRow[]> {
  const sourceLocale = input.sourceLocale?.trim() || "en";
  const branchName = resolvedProjectBranchName(input.branchName);
  const targetLocales = [...new Set(input.targetLocales)];
  if (targetLocales.length === 0) {
    return [];
  }

  const [keys, translations] = await Promise.all([
    db
      .select({
        id: schema.projectTranslationKeys.id,
        sourceText: schema.projectTranslationKeys.sourceText,
        pluralTargetOnly: schema.projectTranslationKeys.pluralTargetOnly,
        pluralCategory: schema.projectTranslationKeys.pluralCategory,
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.organizationId, input.organizationId),
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.branchName, branchName),
          eq(schema.projectTranslationKeys.isHidden, false),
          excludeMarkdownCalloutFenceKeys(),
        ),
      ),
    db
      .select({
        translationKeyId: schema.projectTranslations.translationKeyId,
        targetLocale: schema.projectTranslations.targetLocale,
        text: schema.projectTranslations.text,
        status: schema.projectTranslations.status,
        updatedAt: schema.projectTranslations.updatedAt,
      })
      .from(schema.projectTranslations)
      .innerJoin(
        schema.projectTranslationKeys,
        eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
      )
      .where(
        and(
          eq(schema.projectTranslations.organizationId, input.organizationId),
          eq(schema.projectTranslations.projectId, input.projectId),
          inArray(schema.projectTranslations.targetLocale, targetLocales),
          eq(schema.projectTranslationKeys.branchName, branchName),
          eq(schema.projectTranslationKeys.isHidden, false),
          excludeMarkdownCalloutFenceKeys(),
        ),
      ),
  ]);

  const wordCountByKeyId = new Map(
    keys.map((key) => [key.id, countNativeSourceWords(key.sourceText, sourceLocale)] as const),
  );
  // A plural form ingest added for target locales counts only for locales that use it.
  const categoriesByLocale = keys.some((key) => key.pluralTargetOnly)
    ? await pluralCategoriesByLocale(db, targetLocales)
    : new Map<string, Set<string>>();
  const keyById = new Map(keys.map((key) => [key.id, key] as const));
  const totalsFor = (locale: string) => {
    let phrases = 0;
    let words = 0;
    for (const key of keys) {
      if (pluralFormApplies(key, categoriesByLocale.get(locale))) {
        phrases += 1;
        words += wordCountByKeyId.get(key.id) ?? 0;
      }
    }
    return { phrases, words };
  };

  const statsByLocale = new Map<string, NativeLocaleStats>();
  for (const translation of translations) {
    const key = keyById.get(translation.translationKeyId);
    if (key && !pluralFormApplies(key, categoriesByLocale.get(translation.targetLocale))) {
      continue;
    }
    const wordCount = wordCountByKeyId.get(translation.translationKeyId) ?? 0;
    const current = statsByLocale.get(translation.targetLocale) ?? {
      translatedPhrases: 0,
      approvedPhrases: 0,
      translatedWords: 0,
      approvedWords: 0,
      lastActivityAt: null,
    };
    if (isTranslatedNativeTranslation(translation)) {
      current.translatedPhrases += 1;
      current.translatedWords += wordCount;
    }
    if (translation.status === "approved") {
      current.approvedPhrases += 1;
      current.approvedWords += wordCount;
    }
    if (
      !current.lastActivityAt ||
      new Date(translation.updatedAt).getTime() > new Date(current.lastActivityAt).getTime()
    ) {
      current.lastActivityAt = translation.updatedAt;
    }
    statsByLocale.set(translation.targetLocale, current);
  }

  return targetLocales.map((locale) => {
    const stats = statsByLocale.get(locale);
    const totals = totalsFor(locale);
    return buildLocaleProgressRow({
      locale,
      words: {
        total: totals.words,
        translated: stats?.translatedWords ?? 0,
        approved: stats?.approvedWords ?? 0,
      },
      phrases: {
        total: totals.phrases,
        translated: stats?.translatedPhrases ?? 0,
        approved: stats?.approvedPhrases ?? 0,
      },
      lastActivityAt: toIsoTimestamp(stats?.lastActivityAt),
    });
  });
}
