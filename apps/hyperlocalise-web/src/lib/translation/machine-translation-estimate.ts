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
import { and, eq, exists, inArray } from "drizzle-orm";

import type {
  fileTranslationJobInputSchema,
  KeysTranslationJobInput,
} from "@/api/routes/project/job.schema";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import type { LaraEngineId } from "@/lib/providers/lara/lara-engines";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import {
  pluralCategoriesByLocale,
  pluralFormApplies,
} from "@/lib/projects/files/target-plural-form-entries";
import { keyJobStringsWhere, type KeyJobSelection } from "@/lib/projects/jobs/key-job";
import { loadProjectPretranslationPolicy } from "@/lib/projects/load-project-pretranslation-policy";
import {
  resolvePretranslationPolicy,
  type PretranslationOverride,
} from "@/lib/projects/pretranslation-policy";
import { excludeMarkdownCalloutFenceKeys } from "@/lib/projects/translations/project-translation-service";
import { shouldRetrySameAsSourcePrefill } from "@/lib/projects/translations/should-retry-same-as-source-prefill";
import { shouldPrefillTranslation } from "@/lib/projects/translations/translation-prefill";
import { countRunes } from "@/lib/qa/count-runes";
import { countSourceWords } from "@/lib/reporting/word-analysis";
import type { z } from "zod";

import { reuseFileTranslationMemoryEntries } from "./file-memory";
import { isWritable } from "./key-translation-job";

/** Above this many strings times languages the memory is not searched, so the answer stays quick. */
const MAX_MEMORY_CHECKED_TRANSLATIONS = 50_000;
const MEMORY_LOOKUP_CONCURRENCY = 4;
const CHARACTERS_PER_PRICED_UNIT = 1_000_000;

/** The environment variable with each engine's customer rate. */
const CUSTOMER_RATES = {
  lara: "LARA_CUSTOMER_USD_PER_MILLION_CHARACTERS",
  "lara-think-low": "LARA_THINK_LOW_CUSTOMER_USD_PER_MILLION_CHARACTERS",
} as const satisfies Record<LaraEngineId, keyof typeof env>;

export type MachineTranslationEstimate = {
  /** Source characters to translate as sent, tags and placeholders included, once per language. */
  characters: number;
  /** Words of the same strings, counted once per language too. */
  words: number;
  /** What the characters cost the customer, or null when no rate is set. */
  costUsd: number | null;
  /**
   * Whether exact memory matches are left out of the counts: `unchecked` when there were too many
   * strings to look for them, `ignored` when the jobs do not use the memory.
   */
  memory: "excluded" | "unchecked" | "ignored";
  /** Files whose strings are not read yet, which the counts leave out. */
  uncountedFiles: number;
};

type EstimateJob =
  | { type: "file"; fileInput: z.output<typeof fileTranslationJobInputSchema> }
  | { type: "keys"; keysInput: KeysTranslationJobInput };

/** Jobs that differ only in their files, read together. */
type EstimateGroup = {
  type: EstimateJob["type"];
  sourceLocale: string;
  selection: KeyJobSelection;
  overwriteUnapproved: boolean;
  ignoreTranslationMemory: boolean;
  pretranslation: PretranslationOverride | undefined;
};

type PendingText = { id: string; sourceText: string };

/**
 * What the jobs would send to a machine translation engine: their strings, in each language they
 * still need, without the exact memory matches a job fills first. An estimate, not a quote: a
 * project that also reuses fuzzy matches sends less.
 */
export async function estimateMachineTranslation(input: {
  organizationId: string;
  projectId: string;
  engineId: LaraEngineId;
  jobs: EstimateJob[];
}): Promise<MachineTranslationEstimate> {
  const { jobs, engineId, ...scope } = input;
  const projectPolicy = await loadProjectPretranslationPolicy(scope);
  const totals = { characters: 0, words: 0 };
  let memory: MachineTranslationEstimate["memory"] = jobs.every(ignoresMemory)
    ? "ignored"
    : "excluded";
  let uncountedFiles = 0;

  for (const group of groupJobs(jobs)) {
    if (group.type === "file") uncountedFiles += await countUnreadFiles(scope, group.selection);
    const policy = resolvePretranslationPolicy(projectPolicy, group.pretranslation, {
      ignoreTranslationMemory: group.ignoreTranslationMemory,
    });
    // With AI fill off, what the memory does not fill is left for people.
    if (!policy.aiFill) continue;

    const pending = await pendingByLocale(scope, group);
    const translations = [...pending.values()].reduce((sum, texts) => sum + texts.length, 0);
    const searchMemory =
      !group.ignoreTranslationMemory && translations <= MAX_MEMORY_CHECKED_TRANSLATIONS;
    if (!group.ignoreTranslationMemory && !searchMemory) memory = "unchecked";

    const sizes = new Map<string, { characters: number; words: number }>();
    const sizeOf = ({ id, sourceText }: PendingText) => {
      let size = sizes.get(id);
      if (!size) {
        size = {
          characters: countRunes(sourceText),
          words: countSourceWords(sourceText, group.sourceLocale),
        };
        sizes.set(id, size);
      }
      return size;
    };
    await mapWithConcurrency(
      [...pending],
      MEMORY_LOOKUP_CONCURRENCY,
      async ([targetLocale, texts]) => {
        const reused = searchMemory
          ? (
              await reuseFileTranslationMemoryEntries({
                ...scope,
                sourceLocale: group.sourceLocale,
                targetLocale,
                sourceEntries: Object.fromEntries(texts.map((text) => [text.id, text.sourceText])),
              })
            ).prefilled
          : {};
        for (const text of texts) {
          if (text.id in reused) continue;
          const size = sizeOf(text);
          totals.characters += size.characters;
          totals.words += size.words;
        }
      },
    );
  }

  const rate = env[CUSTOMER_RATES[engineId]];
  return {
    ...totals,
    costUsd: rate === undefined ? null : (totals.characters * rate) / CHARACTERS_PER_PRICED_UNIT,
    memory,
    uncountedFiles,
  };
}

function ignoresMemory(job: EstimateJob) {
  return job.type === "file" && job.fileInput.ignoreTranslationMemory === true;
}

function groupJobs(jobs: EstimateJob[]): EstimateGroup[] {
  const groups = new Map<string, EstimateGroup & { files: Set<string> }>();
  const result: EstimateGroup[] = [];
  for (const job of jobs) {
    if (job.type === "keys") {
      const { sourceLocale, overwriteUnapproved, pretranslation } = job.keysInput;
      result.push({
        type: "keys",
        sourceLocale,
        selection: job.keysInput,
        overwriteUnapproved: overwriteUnapproved === true,
        ignoreTranslationMemory: false,
        pretranslation,
      });
      continue;
    }
    const { sourceFileId, sourceLocale, targetLocales, branch, pretranslation } = job.fileInput;
    const ignoreTranslationMemory = ignoresMemory(job);
    const key = JSON.stringify([
      sourceLocale,
      targetLocales,
      branch,
      ignoreTranslationMemory,
      pretranslation,
    ]);
    const existing = groups.get(key);
    if (existing) {
      existing.files.add(sourceFileId);
      continue;
    }
    groups.set(key, {
      type: "file",
      sourceLocale,
      selection: { targetLocales, branch },
      overwriteUnapproved: false,
      ignoreTranslationMemory,
      pretranslation,
      files: new Set([sourceFileId]),
    });
  }
  for (const { files, ...group } of groups.values()) {
    result.push({ ...group, selection: { ...group.selection, sourceFileIds: [...files] } });
  }
  return result;
}

/** The strings each language still needs, by the rules of the job that would translate them. */
async function pendingByLocale(
  scope: { organizationId: string; projectId: string },
  group: EstimateGroup,
): Promise<Map<string, PendingText[]>> {
  const keys = schema.projectTranslationKeys;
  const translations = schema.projectTranslations;
  const where = keyJobStringsWhere({ ...scope, selection: group.selection });
  const isFile = group.type === "file";
  const targetLocales = [...new Set(group.selection.targetLocales)];
  const strings = await db
    .select({
      id: keys.id,
      sourceText: keys.sourceText,
      pluralTargetOnly: keys.pluralTargetOnly,
      pluralCategory: keys.pluralCategory,
    })
    .from(keys)
    .where(
      isFile
        ? // A file job reads the source file, which lacks the plural forms added for its languages.
          and(where, eq(keys.pluralTargetOnly, false), excludeMarkdownCalloutFenceKeys())
        : where,
    );
  const pending = new Map<string, PendingText[]>();
  if (strings.length === 0) return pending;

  const selectedIds = db.select({ id: keys.id }).from(keys).where(where);
  const existing = new Map(
    (
      await db
        .select({
          keyId: translations.translationKeyId,
          locale: translations.targetLocale,
          text: translations.text,
          status: translations.status,
        })
        .from(translations)
        .where(
          and(
            eq(translations.organizationId, scope.organizationId),
            eq(translations.projectId, scope.projectId),
            inArray(translations.targetLocale, targetLocales),
            inArray(translations.translationKeyId, selectedIds),
          ),
        )
    ).map((row): [string, typeof row] => [`${row.keyId}:${row.locale}`, row]),
  );
  const locks = schema.projectContentEditorSegmentLocks;
  const locked = new Set<string>(
    isFile
      ? []
      : (
          await db
            .select({ keyId: locks.externalStringId, locale: locks.targetLocale })
            .from(locks)
            .where(
              and(
                eq(locks.organizationId, scope.organizationId),
                eq(locks.projectId, scope.projectId),
                inArray(locks.targetLocale, targetLocales),
              ),
            )
        ).map((row) => `${row.keyId}:${row.locale}`),
  );
  const categories = strings.some((string) => string.pluralTargetOnly)
    ? await pluralCategoriesByLocale(db, targetLocales)
    : new Map<string, Set<string>>();

  for (const locale of targetLocales) {
    const texts = strings.filter((string) => {
      const { sourceText } = string;
      if (!sourceText.trim()) return false;
      const id = `${string.id}:${locale}`;
      const saved = existing.get(id);
      if (isFile) {
        return (
          !saved ||
          !shouldPrefillTranslation({ targetText: saved.text, status: saved.status }) ||
          shouldRetrySameAsSourcePrefill({
            sourceText,
            targetText: saved.text,
            status: saved.status,
          })
        );
      }
      return (
        pluralFormApplies(string, categories.get(locale)) &&
        !locked.has(id) &&
        isWritable(saved, group.overwriteUnapproved, {
          sourceText,
          sourceLocale: group.sourceLocale,
          targetLocale: locale,
        })
      );
    });
    if (texts.length > 0) pending.set(locale, texts);
  }
  return pending;
}

/** How many of the files have no strings yet: an upload's strings are read in the background. */
async function countUnreadFiles(
  scope: { organizationId: string; projectId: string },
  selection: KeyJobSelection,
): Promise<number> {
  const versions = schema.repositorySourceFileVersions;
  const files = schema.repositorySourceFiles;
  const keys = schema.projectTranslationKeys;
  const storedFileIds = selection.sourceFileIds ?? [];
  const read = await db
    .selectDistinct({ id: versions.storedFileId })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .where(
      and(
        eq(versions.organizationId, scope.organizationId),
        eq(versions.projectId, scope.projectId),
        eq(
          files.branchName,
          selection.branch
            ? resolvedProjectBranchName(selection.branch)
            : DEFAULT_PROJECT_BRANCH_NAME,
        ),
        inArray(versions.storedFileId, storedFileIds),
        exists(
          db.select({ id: keys.id }).from(keys).where(eq(keys.repositorySourceFileId, files.id)),
        ),
      ),
    );
  return storedFileIds.length - read.length;
}
