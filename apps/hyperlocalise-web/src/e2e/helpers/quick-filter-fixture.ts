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
import { insertJobs } from "@/lib/job-change-events/job-writes";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { seedSourceFile } from "./content-editor-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import { provisionNativeProjectFixture, type NativeProjectFixture } from "./issue-sheet-fixture";

export const FRENCH = "fr-FR";
export const GERMAN = "de-DE";
export const QUICK_LOCALES = [FRENCH, GERMAN] as const;
export type QuickLocale = (typeof QUICK_LOCALES)[number];

/** The title of the job that translated some strings, as the "Translated by" menu lists it. */
export const QUICK_JOB_TITLE = "Quick filter batch";

type State = "none" | "draft" | "approved";
/** Who wrote a French translation's current text. */
type Author = "none" | "member" | "job" | "agent";
type Provenance = "manual" | "translation_job" | "agent" | "import";
type Origin = "machine" | "machine_post_edited" | "human" | "unknown" | "memory";

/** A seeded string, with every value the quick filters, the search and the sorts read. */
export type QuickSeedString = {
  key: string;
  sourceText: string;
  /** Its place in the file, from 1. Keys are not in this order, so key sorts differ from it. */
  position: number;
  tags: string[];
  hidden: boolean;
  states: Record<QuickLocale, State>;
  /** The French text, when French has one. German texts are `DE <key>`. */
  frenchText?: string;
  provenance: Provenance;
  origin: Origin;
  author: Author;
  /** The French translation was written before the source last changed. */
  sourceOutdated: boolean;
  /** An open finding of the last QA scan, in French. */
  qaIssue: boolean;
  /** A plain comment, in French. */
  comment: boolean;
  /** An unresolved issue comment, in French. */
  issue: boolean;
};

/** Thirty source texts: plain words, the shared word "basket", and text with special characters. */
const SOURCES = [
  "Add to basket",
  "Checkout now",
  "Remove from basket",
  "50% off today",
  "snake_case label",
  "Path C:\\temp",
  "Open (beta) menu",
  "Rate *five* stars",
  "🛒 Your cart",
  "سلة التسوق",
  "Order summary",
  "Shipping address",
  "Billing address",
  "Payment method",
  "Gift card",
  "Promo code",
  "Basket total",
  "Continue shopping",
  "Track order",
  "Return policy",
  "Contact support",
  "Sign in",
  "Create account",
  "Forgot password",
  "Order history",
  "Wish list",
  "Basket is empty",
  "Apply coupon",
  "Estimated delivery",
  "Thank you for your order",
] as const;

/** The word only some French translations have, never a source text or key. */
export const TRANSLATION_WORD = "panier";
/** The word some source texts share. */
export const SOURCE_WORD = "basket";

const has = (list: readonly number[], n: number) => list.includes(n);

/**
 * Thirty strings in one file, each quick filter keeping some and leaving out others. `n` is the
 * string's place in the file. French: one in three untranslated, one draft, one approved; German in
 * another pattern, so switching language changes the rows.
 */
export function buildQuickSeed(prefix = "quick"): QuickSeedString[] {
  return SOURCES.map((sourceText, index): QuickSeedString => {
    const n = index + 1;
    const french: State = n % 3 === 1 ? "none" : n % 3 === 2 ? "draft" : "approved";
    const german: State = (["approved", "none", "draft", "none"] as const)[n % 4]!;
    // A permutation of 1..30 (7 and 30 share no factor), so key order is not file order.
    const keyNumber = String(((index * 7) % SOURCES.length) + 1).padStart(2, "0");
    const agent = has([2, 18], n);
    const job = has([9, 21], n);
    const imported = has([15], n);
    const memory = has([24], n);
    const member = has([5, 26], n);
    const provenance: Provenance = agent
      ? "agent"
      : job || memory
        ? "translation_job"
        : imported
          ? "import"
          : "manual";
    const origin: Origin =
      agent || job ? "machine" : memory ? "memory" : imported ? "unknown" : "human";
    return {
      key: `${prefix}.k${keyNumber}`,
      sourceText,
      position: n,
      tags: [
        ...(has([2, 3, 5, 8, 11, 17, 23, 28], n) ? ["checkout"] : []),
        ...(has([1, 3, 9, 17, 27], n) ? ["cart"] : []),
        ...(has([16, 28], n) ? ["promo"] : []),
      ],
      hidden: has([10, 20, 25], n),
      states: { [FRENCH]: french, [GERMAN]: german },
      frenchText:
        french === "none"
          ? undefined
          : has([2, 17, 29], n)
            ? `Voir le ${TRANSLATION_WORD} ${n}`
            : `Texte ${n}`,
      provenance: french === "none" ? "manual" : provenance,
      origin: french === "none" ? "unknown" : origin,
      author:
        french === "none" ? "none" : agent ? "agent" : job ? "job" : member ? "member" : "none",
      sourceOutdated: has([6, 12, 29], n),
      qaIssue: has([3, 8, 14, 23], n),
      comment: has([5, 11, 26], n),
      issue: has([8, 29], n),
    };
  });
}

export type QuickFilter =
  | "all"
  | "untranslated"
  | "needs_review"
  | "reviewed"
  | "has_issues"
  | "qa_issues"
  | "machine_translated"
  | "origin"
  | "translated_by"
  | "with_comments"
  | "source_changed"
  | "hidden"
  | "not_hidden";

/** A qualifier of the "Translated by" filter: the agent, a member or a job. */
export type TranslatedBy = "agent" | "member" | "job";

function translated(string: QuickSeedString, locale: QuickLocale) {
  return string.states[locale] !== "none";
}

/** Whether a string passes a quick filter in a language, worked out from the seed as go-svc does. */
export function passesQuickFilter(
  string: QuickSeedString,
  filter: QuickFilter,
  locale: QuickLocale,
  qualifier?: string,
) {
  const french = locale === FRENCH;
  switch (filter) {
    case "all":
      return true;
    case "untranslated":
      return !translated(string, locale) && !string.hidden;
    case "needs_review":
      return string.states[locale] === "draft";
    case "reviewed":
      return string.states[locale] === "approved";
    case "has_issues":
      return french && string.issue;
    case "qa_issues":
      return french && string.qaIssue;
    case "machine_translated": {
      if (!french || !translated(string, locale)) return false;
      const machine = ["translation_job", "agent", "import"];
      return qualifier ? string.provenance === qualifier : machine.includes(string.provenance);
    }
    case "origin":
      // German translations are seeded with no recorded origin.
      return (
        translated(string, locale) &&
        (!qualifier || (french ? string.origin : "unknown") === qualifier)
      );
    case "translated_by": {
      if (!translated(string, locale)) return false;
      if (!qualifier) return true;
      // German translations have no author: the manual provenance names nobody.
      if (!french) return false;
      // With no revision, the agent is any job or agent provenance, as before revisions were kept.
      if (qualifier === "agent") {
        return (
          string.author !== "member" &&
          (string.provenance === "agent" || string.provenance === "translation_job")
        );
      }
      return string.author === qualifier;
    }
    case "with_comments":
      return french && (string.comment || string.issue);
    case "source_changed":
      return french && translated(string, locale) && string.sourceOutdated;
    case "hidden":
      return string.hidden;
    case "not_hidden":
      return !string.hidden;
  }
}

/** The keys a quick filter shows, in file order. */
export function expectedQuickKeys(
  seed: readonly QuickSeedString[],
  filter: QuickFilter,
  locale: QuickLocale = FRENCH,
  qualifier?: string,
) {
  return [...seed]
    .sort((a, b) => a.position - b.position)
    .filter((string) => passesQuickFilter(string, filter, locale, qualifier))
    .map((string) => string.key);
}

export type QuickSort =
  | "file_order"
  | "file_order_desc"
  | "untranslated_first"
  | "key_asc"
  | "key_desc"
  | "source_length_asc"
  | "source_length_desc"
  | "source_text_asc"
  | "source_text_desc"
  | "target_text_asc"
  | "target_text_desc"
  | "target_length_asc"
  | "target_length_desc"
  | "qa_issues_desc";

/** Characters as Postgres counts them: code points, not UTF-16 units. */
function length(text: string) {
  return [...text].length;
}

/** The translation of a string, or undefined where it has none. */
function translationOf(string: QuickSeedString, locale: QuickLocale) {
  if (locale === FRENCH) return string.frenchText;
  return string.states[locale] === "none" ? undefined : `DE ${string.key}`;
}

/** Compares translations, with the strings that have none last whichever way the rest is sorted. */
function byTranslation(locale: QuickLocale, compareTexts: (a: string, b: string) => number) {
  return (a: QuickSeedString, b: QuickSeedString) => {
    const [first, second] = [translationOf(a, locale), translationOf(b, locale)];
    if (first === undefined || second === undefined) {
      return Number(first === undefined) - Number(second === undefined);
    }
    return compareTexts(first, second);
  };
}

/** The keys in the order a sort puts them, as go-svc orders them. */
export function sortedQuickKeys(
  seed: readonly QuickSeedString[],
  sort: QuickSort,
  locale: QuickLocale = FRENCH,
) {
  const rank = (string: QuickSeedString) => {
    if (string.hidden) return 3;
    return { none: 0, draft: 1, approved: 2 }[string.states[locale]];
  };
  const qaCount = (string: QuickSeedString) => (locale === FRENCH && string.qaIssue ? 1 : 0);
  const sourceAlphabet = new Intl.Collator("en");
  const targetAlphabet = new Intl.Collator(locale);
  const compare: Record<QuickSort, (a: QuickSeedString, b: QuickSeedString) => number> = {
    file_order: () => 0,
    file_order_desc: (a, b) => b.position - a.position,
    untranslated_first: (a, b) => rank(a) - rank(b),
    key_asc: (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    key_desc: (a, b) => (a.key > b.key ? -1 : a.key < b.key ? 1 : 0),
    source_length_asc: (a, b) => length(a.sourceText) - length(b.sourceText),
    source_length_desc: (a, b) => length(b.sourceText) - length(a.sourceText),
    source_text_asc: (a, b) => sourceAlphabet.compare(a.sourceText, b.sourceText),
    source_text_desc: (a, b) => sourceAlphabet.compare(b.sourceText, a.sourceText),
    target_text_asc: byTranslation(locale, (a, b) => targetAlphabet.compare(a, b)),
    target_text_desc: byTranslation(locale, (a, b) => targetAlphabet.compare(b, a)),
    target_length_asc: byTranslation(locale, (a, b) => length(a) - length(b)),
    target_length_desc: byTranslation(locale, (a, b) => length(b) - length(a)),
    qa_issues_desc: (a, b) => qaCount(b) - qaCount(a),
  };
  return [...seed]
    .sort((a, b) => compare[sort](a, b) || a.position - b.position)
    .map((string) => string.key);
}

/**
 * The keys a search finds in a language: the text is in the key, the source text or the
 * translation, ignoring case, and matched literally (`%`, `_` and `\` are not wildcards).
 */
export function searchedQuickKeys(
  seed: readonly QuickSeedString[],
  search: string,
  locale: QuickLocale = FRENCH,
) {
  const needle = search.trim().toLowerCase();
  return [...seed]
    .sort((a, b) => a.position - b.position)
    .filter((string) => {
      const translation =
        locale === FRENCH
          ? (string.frenchText ?? "")
          : string.states[GERMAN] === "none"
            ? ""
            : `DE ${string.key}`;
      return [string.key, string.sourceText, translation].some((text) =>
        text.toLowerCase().includes(needle),
      );
    })
    .map((string) => string.key);
}

type ProjectRef = { organizationId: string; projectId: string; userId: string };

export type QuickSeededFile = {
  sourcePath: string;
  /** Translation key ids by string key. */
  keyIds: Record<string, string>;
};

/** A finished job, which the "Translated by" filter lists by its title. */
async function seedTranslationJob({ organizationId, projectId, userId }: ProjectRef) {
  const jobId = `job_${randomUUID()}`;
  await insertJobs(db, {
    values: {
      id: jobId,
      organizationId,
      projectId,
      ownerUserId: userId,
      assigneeType: "user",
      kind: "proofread",
      status: "waiting_for_review",
      inputPayload: {
        sourceLocale: "en-US",
        targetLocales: [FRENCH],
        metadata: { title: QUICK_JOB_TITLE },
      },
    },
  });
  return jobId;
}

/**
 * Adds a file with these strings to a project, with every value the quick filters read: French and
 * German translations with their provenance, origin and author, a QA scan's findings, comments
 * and issues.
 */
export async function seedQuickFile(
  project: ProjectRef,
  sourcePath: string,
  strings: readonly QuickSeedString[],
  jobId?: string,
): Promise<QuickSeededFile> {
  const { organizationId, projectId, userId } = project;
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
  for (const string of strings) {
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId,
        projectId,
        repositorySourceFileId: sourceFile!.id,
        key: string.key,
        sourceText: string.sourceText,
        normalizedSourceText: string.sourceText.toLowerCase(),
        tags: string.tags,
        isHidden: string.hidden,
        position: string.position,
      })
      .returning({ id: schema.projectTranslationKeys.id });
    keyIds[string.key] = key!.id;

    if (string.states[FRENCH] !== "none") {
      const [translation] = await db
        .insert(schema.projectTranslations)
        .values({
          organizationId,
          projectId,
          translationKeyId: key!.id,
          targetLocale: FRENCH,
          text: string.frenchText!,
          status: string.states[FRENCH] === "approved" ? "approved" : "needs_review",
          provenance: string.provenance,
          origin: string.origin,
          sourceJobId: string.author === "job" ? (jobId ?? null) : null,
          sourceOutdated: string.sourceOutdated,
        })
        .returning({ id: schema.projectTranslations.id });
      if (string.author === "member") {
        // The member's own write of the current text, which "Translated by" reads.
        await db.insert(schema.projectTranslationRevisions).values({
          organizationId,
          projectId,
          translationId: translation!.id,
          translationKeyId: key!.id,
          targetLocale: FRENCH,
          text: string.frenchText!,
          status: string.states[FRENCH] === "approved" ? "approved" : "needs_review",
          provenance: "manual",
          origin: "human",
          actorKind: "user",
          actorUserId: userId,
        });
      }
    }
    if (string.states[GERMAN] !== "none") {
      await db.insert(schema.projectTranslations).values({
        organizationId,
        projectId,
        translationKeyId: key!.id,
        targetLocale: GERMAN,
        text: `DE ${string.key}`,
        status: string.states[GERMAN] === "approved" ? "approved" : "needs_review",
      });
    }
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
        targetText: string.frenchText ?? "",
      })),
    );
  }

  const comments = strings.flatMap((string) => [
    ...(string.comment
      ? [
          {
            organizationId,
            projectId,
            translationKeyId: keyIds[string.key]!,
            targetLocale: FRENCH,
            text: "Is this the right tone?",
            authorUserId: userId,
          },
        ]
      : []),
    ...(string.issue
      ? [
          {
            organizationId,
            projectId,
            translationKeyId: keyIds[string.key]!,
            targetLocale: FRENCH,
            text: "This reads wrong.",
            authorUserId: userId,
            type: "issue" as const,
            status: "unresolved",
            issueType: "translation_mistake",
          },
        ]
      : []),
  ]);
  if (comments.length > 0) {
    await db.insert(schema.projectTranslationComments).values(comments);
  }

  return { sourcePath, keyIds };
}

/**
 * A project in French and German, in the person's default team, with one file of the quick seed
 * and the job that translated some of it. The person must have signed in once.
 */
export async function provisionQuickFilterFixture(
  identity: EmulatorIdentity,
  strings: readonly QuickSeedString[] = buildQuickSeed(),
): Promise<{
  project: NativeProjectFixture;
  file: QuickSeededFile;
  seed: QuickSeedString[];
  jobId: string;
}> {
  const project = await provisionNativeProjectFixture(identity, "Quick Filter E2E", {
    targetLocales: [...QUICK_LOCALES],
  });
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: project.userId,
  });
  const jobId = await seedTranslationJob(project);
  const file = await seedQuickFile(
    project,
    `locales/quick-${randomUUID().slice(0, 8)}.json`,
    strings,
    jobId,
  );
  return { project, file, seed: [...strings], jobId };
}
