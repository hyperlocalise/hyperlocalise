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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import {
  compactAdvancedQueueFilter,
  type ContentEditorAdvancedQueueFilter,
  type ContentEditorStringType,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { seedSourceFile } from "./content-editor-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import { provisionNativeProjectFixture, type NativeProjectFixture } from "./issue-sheet-fixture";

export const FRENCH = "fr-FR";
export const GERMAN = "de-DE";
/** The project's languages: two, so a string can be translated or approved in one only. */
export const FILTER_LOCALES = [FRENCH, GERMAN] as const;
export type FilterLocale = (typeof FILTER_LOCALES)[number];

/** The days the strings were added and updated on, at noon UTC. */
export const FILTER_DAYS = ["2026-11-01", "2026-11-10", "2026-11-20"] as const;
/** The project's tags, which native projects filter by as labels. */
export const FILTER_TAGS = ["checkout", "cart", "promo"] as const;

type TranslationState = "none" | "draft" | "approved";
type ScreenshotState = "none" | "manual" | "auto";

/** A seeded string, with every value the advanced filter reads. */
export type FilterSeedString = {
  key: string;
  sourceText: string;
  type: ContentEditorStringType;
  tags: string[];
  translations: Record<FilterLocale, TranslationState>;
  /** An open finding from the last QA scan, in French only. */
  qaIssue: boolean;
  /** A comment in French only. */
  comment: boolean;
  screenshot: ScreenshotState;
  hidden: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const TYPES: readonly ContentEditorStringType[] = ["plain", "plural", "icu", "asset"];
const TAG_SETS: readonly string[][] = [[], ["checkout"], ["cart"], ["checkout", "cart"], ["promo"]];
const STATES: readonly TranslationState[] = ["none", "draft", "approved"];
/** The word some source texts share, for the search box. */
export const SEARCH_WORD = "Basket";

/** What each string type is stored as on a native key. Ingest stores plain JSON entries as "string". */
const STORED_TYPE: Record<ContentEditorStringType, string> = {
  plain: "string",
  plural: "plural",
  icu: "icu",
  asset: "asset",
};

function noon(day: string) {
  return new Date(`${day}T12:00:00.000Z`);
}

function sourceTextFor(type: ContentEditorStringType, word: string, number: string) {
  switch (type) {
    case "plain":
      return `${word} line ${number}`;
    case "plural":
      return `{count, plural, one {# ${word} ${number}} other {# ${word}s ${number}}}`;
    case "icu":
      return `${word} for {name} ${number}`;
    case "asset":
      return `${word} banner ${number}`;
  }
}

/**
 * Forty strings that between them take every value of every field, each value on some strings and
 * not on others, plus two strings updated either side of midnight UTC on 10 November.
 */
export function buildFilterSeed(prefix = "filter"): FilterSeedString[] {
  const strings = Array.from({ length: 40 }, (_, index): FilterSeedString => {
    const number = String(index + 1).padStart(2, "0");
    const type = TYPES[index % TYPES.length]!;
    const added = FILTER_DAYS[Math.floor(index / 2) % 3]!;
    const touched = FILTER_DAYS[Math.floor(index / 5) % 3]!;
    const updated = touched < added ? added : touched;
    return {
      key: `${prefix}.s${number}`,
      sourceText: sourceTextFor(type, index % 3 === 1 ? SEARCH_WORD : "Order", number),
      type,
      tags: TAG_SETS[index % TAG_SETS.length]!,
      translations: {
        [FRENCH]: STATES[index % 3]!,
        [GERMAN]: STATES[Math.floor(index / 3) % 3]!,
      },
      qaIssue: index % 5 === 2,
      comment: index % 7 === 3,
      screenshot: index % 8 === 3 ? "manual" : index % 8 === 6 ? "auto" : "none",
      hidden: index % 10 === 9,
      createdAt: noon(added),
      updatedAt: noon(updated),
    };
  });
  const edge = (number: string, updatedAt: string): FilterSeedString => ({
    key: `${prefix}.s${number}`,
    sourceText: `Order edge ${number}`,
    type: "plain",
    tags: [],
    translations: { [FRENCH]: "draft", [GERMAN]: "none" },
    qaIssue: false,
    comment: false,
    screenshot: "none",
    hidden: false,
    createdAt: noon(FILTER_DAYS[0]),
    updatedAt: new Date(updatedAt),
  });
  return [
    ...strings,
    // The last minute of 10 November, and the first of the 11th, in UTC.
    edge("41", "2026-11-10T23:59:00.000Z"),
    edge("42", "2026-11-11T00:00:00.000Z"),
  ];
}

/** The calendar day of a moment in a time zone, as YYYY-MM-DD. */
export function dayIn(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function inRange(date: Date, timeZone: string, from?: string, to?: string) {
  const day = dayIn(date, timeZone);
  return (!from || day >= from) && (!to || day <= to);
}

/** Done in some of the project's languages but not all. */
function partly(
  string: FilterSeedString,
  done: (state: FilterSeedString["translations"][FilterLocale]) => boolean,
) {
  const count = FILTER_LOCALES.filter((locale) => done(string.translations[locale])).length;
  return count > 0 && count < FILTER_LOCALES.length;
}

/**
 * The keys a filter should show in one language, worked out from the seed alone. The partial
 * statuses look at every target language; the others at the open one. Days are counted in
 * timeZone, the person's own, as go-svc does.
 */
export function expectedFilterKeys(
  seed: readonly FilterSeedString[],
  filter: ContentEditorAdvancedQueueFilter,
  locale: FilterLocale = FRENCH,
  timeZone = "UTC",
): string[] {
  const f = compactAdvancedQueueFilter(filter);
  return seed
    .filter((string) => {
      const state = string.translations[locale];
      const inLocale = locale === FRENCH;
      if (!inRange(string.createdAt, timeZone, f.addedFrom, f.addedTo)) return false;
      if (!inRange(string.updatedAt, timeZone, f.updatedFrom, f.updatedTo)) return false;
      if (f.withoutLabels && string.tags.length > 0) return false;
      if (f.includeLabelIds) {
        const has = (tag: string) => string.tags.includes(tag);
        const included =
          f.includeLabelMode === "include_any"
            ? f.includeLabelIds.some(has)
            : f.includeLabelIds.every(has);
        if (!included) return false;
      }
      if (f.excludeLabelIds) {
        const has = (tag: string) => string.tags.includes(tag);
        const excluded =
          f.excludeLabelMode === "exclude_any"
            ? f.excludeLabelIds.some(has)
            : f.excludeLabelIds.every(has);
        if (excluded) return false;
      }
      // A plural is written as an ICU message, so the ICU type keeps it too.
      const types = string.type === "plural" ? ["plural", "icu"] : [string.type];
      if (f.stringType && !types.includes(f.stringType)) return false;
      if (
        f.translationStatus === "untranslated" &&
        (state !== "none" || (string.hidden && f.visibility !== "hidden"))
      ) {
        return false;
      }
      if (f.translationStatus === "translated" && state === "none") return false;
      if (f.translationStatus === "partially_translated" && !partly(string, (s) => s !== "none")) {
        return false;
      }
      if (f.approvalStatus === "approved" && state !== "approved") return false;
      if (f.approvalStatus === "not_approved" && state !== "draft") return false;
      if (f.approvalStatus === "partially_approved" && !partly(string, (s) => s === "approved")) {
        return false;
      }
      const qaIssue = inLocale && string.qaIssue;
      if (f.qaIssues === "with" && !qaIssue) return false;
      if (f.qaIssues === "without" && qaIssue) return false;
      const comment = inLocale && string.comment;
      if (f.comments === "with" && !comment) return false;
      if (f.comments === "without" && comment) return false;
      if (f.screenshots === "with" && string.screenshot !== "manual") return false;
      if (f.screenshots === "without" && string.screenshot !== "none") return false;
      if (f.screenshots === "auto_only" && string.screenshot !== "auto") return false;
      if (f.visibility === "hidden" && !string.hidden) return false;
      if (f.visibility === "visible" && string.hidden) return false;
      return true;
    })
    .map((string) => string.key)
    .sort();
}

type ProjectRef = { organizationId: string; projectId: string };

export type FilterSeededFile = {
  sourcePath: string;
  /** Translation key ids by string key. */
  keyIds: Record<string, string>;
};

/**
 * Adds a file with these strings to a project, with every value the advanced filter reads: key
 * fields, French and German translations, a QA scan's findings, comments and screenshot bindings.
 */
export async function seedFilterFile(
  project: ProjectRef & { userId: string },
  sourcePath: string,
  strings: readonly FilterSeedString[],
): Promise<FilterSeededFile> {
  const { organizationId, projectId } = project;
  await seedSourceFile(project, sourcePath, []);
  const [sourceFile] = await db
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
      ),
    );

  const keyIds: Record<string, string> = {};
  const translations: (typeof schema.projectTranslations.$inferInsert)[] = [];
  for (const [index, string] of strings.entries()) {
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId,
        projectId,
        repositorySourceFileId: sourceFile!.id,
        key: string.key,
        sourceText: string.sourceText,
        normalizedSourceText: string.sourceText.toLowerCase(),
        type: STORED_TYPE[string.type],
        tags: string.tags,
        isHidden: string.hidden,
        position: index + 1,
        createdAt: string.createdAt,
        updatedAt: string.updatedAt,
      })
      .returning({ id: schema.projectTranslationKeys.id });
    keyIds[string.key] = key!.id;
    for (const locale of FILTER_LOCALES) {
      const state = string.translations[locale];
      if (state === "none") continue;
      translations.push({
        organizationId,
        projectId,
        translationKeyId: key!.id,
        targetLocale: locale,
        text: `${locale === FRENCH ? "FR" : "DE"} ${string.key}`,
        status: state === "approved" ? "approved" : "needs_review",
      });
    }
  }
  if (translations.length > 0) {
    await db.insert(schema.projectTranslations).values(translations);
  }

  const withQa = strings.filter((string) => string.qaIssue);
  if (withQa.length > 0) {
    const [run] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId,
        projectId,
        trigger: "manual",
        status: "succeeded",
        findingCount: withQa.length,
        warningCount: withQa.length,
        summary: { byCheckType: { spelling: withQa.length }, bySeverity: {}, byLocale: {} },
        startedAt: new Date(),
        completedAt: new Date(),
      })
      .returning({ id: schema.translationQaRuns.id });
    await db.insert(schema.translationQaFindings).values(
      withQa.map((string) => ({
        runId: run!.id,
        organizationId,
        projectId,
        translationKeyId: keyIds[string.key]!,
        sourcePath,
        key: string.key,
        targetLocale: FRENCH,
        checkType: "spelling",
        severity: "warning" as const,
        category: "fluency",
        message: "Possible spelling mistake",
        sourceText: string.sourceText,
        targetText: `FR ${string.key}`,
      })),
    );
  }

  const withComment = strings.filter((string) => string.comment);
  if (withComment.length > 0) {
    await db.insert(schema.projectTranslationComments).values(
      withComment.map((string) => ({
        organizationId,
        projectId,
        translationKeyId: keyIds[string.key]!,
        targetLocale: FRENCH,
        text: "Is this the right tone?",
        authorUserId: project.userId,
      })),
    );
  }

  const withScreenshot = strings.filter((string) => string.screenshot !== "none");
  if (withScreenshot.length > 0) {
    const [screenshot] = await db
      .insert(schema.projectVisualContextScreenshots)
      .values({
        organizationId,
        projectId,
        filename: "checkout.png",
        contentType: "image/png",
        objectLocation: "s3",
        objectKey: `e2e/${randomUUID()}/checkout.png`,
      })
      .returning({ id: schema.projectVisualContextScreenshots.id });
    await db.insert(schema.projectVisualContextBindings).values(
      withScreenshot.map((string) => ({
        organizationId,
        projectId,
        screenshotId: screenshot!.id,
        translationKeyId: keyIds[string.key]!,
        source: string.screenshot,
      })),
    );
  }

  return { sourcePath, keyIds };
}

/**
 * A project in French and German, in the person's default team, with one file of these strings.
 * The person must have signed in once.
 */
export async function provisionFilterFixture(
  identity: EmulatorIdentity,
  strings: readonly FilterSeedString[] = buildFilterSeed(),
): Promise<{ project: NativeProjectFixture; file: FilterSeededFile; seed: FilterSeedString[] }> {
  const project = await provisionNativeProjectFixture(identity, "Advanced Filter E2E", {
    targetLocales: [...FILTER_LOCALES],
  });
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: project.userId,
  });
  const file = await seedFilterFile(
    project,
    `locales/filter-${randomUUID().slice(0, 8)}.json`,
    strings,
  );
  return { project, file, seed: [...strings] };
}

/** Plain strings with no other value set, such as for a project of many strings. */
export function plainStrings(
  prefix: string,
  count: number,
  tags: (index: number) => string[] = () => [],
): FilterSeedString[] {
  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(String(count).length, "0");
    return {
      key: `${prefix}.s${number}`,
      sourceText: `Line ${number}`,
      type: "plain",
      tags: tags(index),
      translations: { [FRENCH]: "none", [GERMAN]: "none" },
      qaIssue: false,
      comment: false,
      screenshot: "none",
      hidden: false,
      createdAt: noon(FILTER_DAYS[0]),
      updatedAt: noon(FILTER_DAYS[0]),
    };
  });
}

/** Adds many plain strings to a file at once, faster than {@link seedFilterFile} one by one. */
export async function seedManyPlainStrings(
  project: ProjectRef & { userId: string },
  sourcePath: string,
  strings: readonly FilterSeedString[],
) {
  const { organizationId, projectId } = project;
  await seedSourceFile(project, sourcePath, []);
  const [sourceFile] = await db
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
      ),
    );
  const BATCH = 500;
  for (let start = 0; start < strings.length; start += BATCH) {
    await db.insert(schema.projectTranslationKeys).values(
      strings.slice(start, start + BATCH).map((string, offset) => ({
        organizationId,
        projectId,
        repositorySourceFileId: sourceFile!.id,
        key: string.key,
        sourceText: string.sourceText,
        normalizedSourceText: string.sourceText.toLowerCase(),
        type: STORED_TYPE[string.type],
        tags: string.tags,
        position: start + offset + 1,
        createdAt: string.createdAt,
        updatedAt: string.updatedAt,
      })),
    );
  }
}
