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
import type { TranslationModelChoice, TranslationModelGroup } from "./translation-model-choice";
import { loadTranslationModelGroups } from "./translation-model-groups";
import {
  sumFailureCounts,
  workspaceKeyFailureCause,
  type FailureCause,
} from "@/lib/job-events/failure-cause";
import type { TranslationRevisionQaCheck } from "@/lib/qa/revision-qa-check";
import { and, eq, inArray, not, sql } from "drizzle-orm";
import { classifyModelFailure, NO_TRANSLATION_PROBLEM } from "@/lib/translation/model-failure";
import { z } from "zod";

import {
  completeAndTrackBillableUsage,
  formatUsageControlError,
  modelUsageKeySuffix,
  trackAiCreditUsageInAutumn,
} from "@/lib/billing/usage-control";
import { enqueueAgentTranslationActivities } from "@/lib/activity-log/file-segment-events";
import { db, schema } from "@/lib/database/client";
import { effectivePlaceholderPatternsSql } from "@/lib/projects/files/effective-placeholder-patterns";
import {
  pluralCategoriesByLocale,
  pluralFormApplies,
} from "@/lib/projects/files/target-plural-form-entries";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { changedSinceJobStarted } from "@/lib/projects/translations/project-translation-job-guard";
import {
  projectTranslationRevisionColumns,
  recordProjectTranslationRevisions,
  writeProjectTranslations,
} from "@/lib/projects/translations/project-translation-revisions";
import { defaultTranslationMemoryMatchResolution } from "@/lib/providers/capabilities/match-resolution";
import {
  customPlaceholderInstructions,
  joinInstructions,
} from "@/lib/translation/custom-placeholder-protection";
import {
  checkTranslation,
  jobRevisionQaCheck,
  isUntranslatedCopy,
  withRetryFeedback,
} from "@/lib/translation/accept-translations";
import { TranslationContextBuilder } from "@/lib/translation/context";
import {
  listCachedProjectStringRepositoryContexts,
  stringContextKey,
} from "@/lib/projects/string-context/project-string-context-service";
import type {
  StringTranslationJobResult,
  StringTranslationVisualContext,
} from "@/lib/translation/domain";
import {
  resolveWorkspaceKnowledgeFlag,
  resolveWorkspaceTranslateVisualContextFlag,
} from "@/lib/flags/workspace-flags";
import { loadQeVisualContext, type QeLoadVisualContext } from "@/lib/qa/quality-visual-context";
import { countSourceWords } from "@/lib/reporting/word-analysis";
import { loadProjectPretranslationPolicy } from "@/lib/projects/load-project-pretranslation-policy";
import {
  DEFAULT_PRETRANSLATION_POLICY,
  pretranslationOverrideSchema,
  resolvePretranslationPolicy,
  type PretranslationPolicy,
} from "@/lib/projects/pretranslation-policy";
import { captureAnalysis, captureJobStatus, recordCompletions } from "@/lib/reporting/capture";
import { findCustomPlaceholderMismatch } from "@/lib/translation/custom-placeholder-protection";
import { countRunes } from "@/lib/qa/count-runes";
import type { MemoryMatch } from "@/lib/reporting/memory-match-index";
import {
  findFileTranslationMemoryFuzzyMatches,
  reuseFileTranslationMemoryEntries,
} from "@/lib/translation/file-memory";
import {
  EXACT_MEMORY_MATCH_SCORE,
  isConfirmableMemoryMatchScore,
} from "@/lib/translation/memory-match-score";
import {
  OrganizationModelResolver,
  StringTranslationOutputError,
} from "@/lib/translation/generation";
import {
  addTokenUsage,
  type KeyTranslationBatchResult,
  type KeyTranslationJobOutcome,
  type KeyTranslationTokenUsage,
} from "@/lib/translation/key-translation-job-results";
import {
  keepLaraLocales,
  mergeLaraCharacters,
  type LaraCharacters,
} from "@/lib/billing/lara-characters";
import { billLaraUsage } from "@/lib/translation/lara-string-translation";
import { reportingEveryEngineFailure } from "@/lib/translation/machine-translation-string-engine";
import {
  generationModelFromGatewayId,
  machineTranslationProvenance,
} from "@/lib/translation/generation-provenance";
import {
  recordTranslationJobKeyInputs,
  translationJobKeyInput,
} from "@/lib/translation/translation-job-key-input";
import { recordModelGenerationProvenance } from "@/lib/translation/generation-provenance-store";
import { awaitsSourceReviewSql } from "@/lib/projects/source-review/source-review";
import { tagSyncChanges } from "@/lib/sync/sync-changes";
import { safeErrorMessage } from "@/lib/safe-error-log-fields";

/** Key ids read per query when finding a job's fuzzy memory matches. */
const KEY_SOURCE_LOOKUP_BATCH_SIZE = 1000;
/** Model calls in flight at once within a batch. */
const KEY_TRANSLATION_CONCURRENCY = 4;

const keyTranslationJobInputSchema = z.object({
  metadata: z.record(z.string(), z.unknown()).optional(),
  sourceLocale: z.string().min(1),
  targetLocales: z.array(z.string().min(1)).min(1),
  overwriteUnapproved: z.boolean().optional(),
  replaceRejected: z.boolean().optional(),
  pretranslation: pretranslationOverrideSchema.optional(),
});

export type KeyTranslationJobPlan = {
  /** The models the job translates on, with the languages of each. */
  modelGroups: TranslationModelGroup[];
  organizationId: string;
  sourceLocale: string;
  targetLocales: string[];
  overwriteUnapproved: boolean;
  /** The job counts rejected translations as missing. Not set on plans stored before this. */
  replaceRejected?: boolean;
  /** Each string with the languages it still needs. Strings that need none are left out. */
  items: Array<{ translationKeyId: string; targetLocales: string[] }>;
  stringCount: number;
  /** Database time of the plan. A translation changed after it was written by someone else. */
  plannedAt: string;
  knowledgeMemoryEnabled: boolean;
  /** The project's Strict terminology setting: a retry that still breaks a glossary term is dropped. */
  strictTerminology: boolean;
  /**
   * The project's pre-translation settings with the job's overrides: how far the memory fills
   * strings, which exact matches are confirmed and locked, and whether the model fills the rest.
   * Missing on plans stored before the settings applied to key jobs.
   */
  pretranslation?: PretranslationPolicy;
};

/**
 * Whether a job may write a translation in this state. A Needs review copy of the source is no
 * translation, so it counts as missing, as in the file job's prefill. So does a rejected one, for
 * a job made of untranslated strings (`replaceRejected`).
 */
export function isWritable(
  existing: { text: string; status: string } | undefined,
  overwriteUnapproved: boolean,
  copy: { sourceText: string; sourceLocale: string; targetLocale: string },
  replaceRejected = false,
) {
  if (!existing) return true;
  if (existing.status === "approved") return false;
  if (overwriteUnapproved || existing.text.trim() === "") return true;
  if (replaceRejected && existing.status === "rejected") return true;
  return (
    existing.status === "needs_review" &&
    isUntranslatedCopy({ ...copy, translatedText: existing.text })
  );
}

/**
 * Whether the job still runs under this workflow run. A cancel, a manual fail or a retry hands the
 * job to no run or another one, and this run must then stop writing.
 */
async function ownsJob(
  database: Pick<typeof db, "select">,
  input: { jobId: string; workflowRunId: string },
  lock = false,
) {
  const query = database
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.status, "running"),
        eq(schema.jobs.workflowRunId, input.workflowRunId),
      ),
    )
    .limit(1);
  const rows = lock ? await query.for("share") : await query;
  return rows.length > 0;
}

function lockKey(translationKeyId: string, targetLocale: string) {
  return `${translationKeyId}\u0000${targetLocale}`;
}

async function loadLocks(input: {
  organizationId: string;
  projectId: string;
  translationKeyIds: string[];
  targetLocales: string[];
  database?: Pick<typeof db, "select">;
}) {
  const locks = schema.projectContentEditorSegmentLocks;
  const rows = await (input.database ?? db)
    .select({ externalStringId: locks.externalStringId, targetLocale: locks.targetLocale })
    .from(locks)
    .where(
      and(
        eq(locks.organizationId, input.organizationId),
        eq(locks.projectId, input.projectId),
        inArray(locks.externalStringId, input.translationKeyIds),
        inArray(locks.targetLocale, input.targetLocales),
      ),
    );
  return new Set(rows.map((row) => lockKey(row.externalStringId, row.targetLocale)));
}

/**
 * Lists the job's visible strings and, for each, the languages it may write: missing or empty
 * translations, or with `overwriteUnapproved` any that are not approved, and never a language
 * the string is locked in.
 */
export async function planKeyTranslationJob(input: {
  jobId: string;
  projectId: string;
}): Promise<KeyTranslationJobPlan | null> {
  const [job] = await db
    .select({ organizationId: schema.jobs.organizationId, inputPayload: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.id, input.jobId), eq(schema.jobs.projectId, input.projectId)))
    .limit(1);
  const parsed = keyTranslationJobInputSchema.safeParse(job?.inputPayload);
  if (!job || !parsed.success) {
    return null;
  }
  const { sourceLocale, targetLocales } = parsed.data;
  const modelGroups = await loadTranslationModelGroups({
    organizationId: job.organizationId,
    metadata: parsed.data.metadata,
    targetLocales,
  });
  const overwriteUnapproved = parsed.data.overwriteUnapproved === true;
  const replaceRejected = parsed.data.replaceRejected === true;
  const plannedAt = (await db.execute<{ now: string }>(sql`select now()::text as now`)).rows[0]!
    .now;
  const knowledgeMemoryEnabled = await resolveWorkspaceKnowledgeFlag({
    organizationId: job.organizationId,
  }).catch(() => false);
  const pretranslation = resolvePretranslationPolicy(
    await loadProjectPretranslationPolicy({
      organizationId: job.organizationId,
      projectId: input.projectId,
    }),
    parsed.data.pretranslation,
  );
  const { strictTerminology } = pretranslation;

  const keys = schema.projectTranslationKeys;
  const rows = await db
    .select({
      id: keys.id,
      sourceText: keys.sourceText,
      pluralTargetOnly: keys.pluralTargetOnly,
      pluralCategory: keys.pluralCategory,
    })
    .from(schema.translationJobKeys)
    .innerJoin(keys, eq(keys.id, schema.translationJobKeys.translationKeyId))
    .where(
      and(
        eq(schema.translationJobKeys.jobId, input.jobId),
        eq(keys.organizationId, job.organizationId),
        eq(keys.projectId, input.projectId),
        eq(keys.isHidden, false),
        // Left out until a person approves their source text.
        not(awaitsSourceReviewSql()),
      ),
    )
    .orderBy(keys.id);
  const keyIds = rows.map((row) => row.id);
  if (keyIds.length === 0) {
    return {
      modelGroups,
      organizationId: job.organizationId,
      sourceLocale,
      targetLocales,
      overwriteUnapproved,
      replaceRejected,
      items: [],
      stringCount: 0,
      plannedAt,
      knowledgeMemoryEnabled,
      strictTerminology,
      pretranslation,
    };
  }

  const existing = new Map<string, { text: string; status: string }>();
  const translations = schema.projectTranslations;
  const existingRows = await db
    .select({
      translationKeyId: translations.translationKeyId,
      targetLocale: translations.targetLocale,
      text: translations.text,
      status: translations.status,
    })
    .from(translations)
    .where(
      and(
        eq(translations.organizationId, job.organizationId),
        inArray(translations.translationKeyId, keyIds),
        inArray(translations.targetLocale, targetLocales),
      ),
    );
  for (const row of existingRows) {
    existing.set(lockKey(row.translationKeyId, row.targetLocale), row);
  }
  const locked = await loadLocks({
    organizationId: job.organizationId,
    projectId: input.projectId,
    translationKeyIds: keyIds,
    targetLocales,
  });

  // A plural form ingest added for target locales is translated only for locales that use it.
  const categoriesByLocale = rows.some((row) => row.pluralTargetOnly)
    ? await pluralCategoriesByLocale(db, targetLocales)
    : new Map<string, Set<string>>();
  const items: KeyTranslationJobPlan["items"] = [];
  for (const row of rows) {
    const { id: translationKeyId, sourceText } = row;
    const needed = targetLocales.filter((locale) => {
      const id = lockKey(translationKeyId, locale);
      return (
        pluralFormApplies(row, categoriesByLocale.get(locale)) &&
        !locked.has(id) &&
        isWritable(
          existing.get(id),
          overwriteUnapproved,
          { sourceText, sourceLocale, targetLocale: locale },
          replaceRejected,
        )
      );
    });
    if (needed.length > 0) {
      items.push({ translationKeyId, targetLocales: needed });
    }
  }

  return {
    modelGroups,
    organizationId: job.organizationId,
    sourceLocale,
    targetLocales,
    overwriteUnapproved,
    replaceRejected,
    items,
    stringCount: keyIds.length,
    plannedAt,
    knowledgeMemoryEnabled,
    strictTerminology,
    pretranslation,
  };
}

/**
 * What a key job's write of one string did: the languages it saved, nothing because the job no
 * longer runs under this workflow run, or nothing because the string's source changed after the
 * texts were made from it.
 */
export type KeyJobWriteResult =
  | {
      status: "saved";
      locales: string[];
      /** Of `locales`, those that replaced a machine translation this job had already saved. */
      repeatedLocales: string[];
    }
  | { status: "stopped" }
  | { status: "source_changed" };

/**
 * Saves one string's machine translations as Needs review, or as approved (and locked) when the
 * project confirms the exact memory match they came from. The rules of `planKeyTranslationJob`
 * are checked again under the key lock, and a translation someone else changed after the plan is
 * kept, so work approved, typed or locked while the job ran survives. Texts made from a source
 * that has changed since are not saved: the key's row lock, held until the write commits, keeps
 * the source from changing between the check and the write.
 */
export async function persistKeyJobTranslations(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  workflowRunId: string;
  plannedAt: string;
  translationKeyId: string;
  /** The source text the translations were made from, by the model or the memory lookup. */
  sourceText: string;
  sourceLocale: string;
  overwriteUnapproved: boolean;
  replaceRejected?: boolean;
  translations: Array<{
    locale: string;
    text: string;
    /** QA checks the job ran on the text, stored on its revision. */
    qaCheck?: TranslationRevisionQaCheck | null;
    /** Saved as approved: an exact or in-context memory match the project confirms. */
    approved?: boolean;
    /** With `approved`: also locked, so it skips post-editing. */
    lock?: boolean;
  }>;
  /** Shown in the activity log next to each translation the agent wrote. */
  activity?: { modelId: string | null; sourcePath: string | null };
  /**
   * Who wrote the texts: the model (`machine`, the default) or the translation memory
   * (`memory`), so Reports and the editor tell machine translation from memory reuse.
   */
  origin?: "machine" | "memory";
}): Promise<KeyJobWriteResult> {
  const candidates = input.translations.filter((translation) => translation.text.trim() !== "");
  if (candidates.length === 0) {
    return { status: "saved", locales: [], repeatedLocales: [] };
  }
  const targetLocales = candidates.map((translation) => translation.locale);
  const addedLocales = new Set<string>();
  const approvedLocales = new Set<string>();

  const result = await writeProjectTranslations(
    db,
    {
      organizationId: input.organizationId,
      translationKeyIds: [input.translationKeyId],
      targetLocales,
      actor: { actorKind: "agent" },
      operationId: `job:${input.jobId}`,
    },
    async (tx, before): Promise<KeyJobWriteResult> => {
      // Held until the write commits, so a cancel can't slip in between the check and the write.
      if (!(await ownsJob(tx, input, true))) {
        return { status: "stopped" };
      }
      // `writeProjectTranslations` holds the key's row lock, so this source stays until commit.
      const [key] = await tx
        .select({
          isHidden: schema.projectTranslationKeys.isHidden,
          sourceText: schema.projectTranslationKeys.sourceText,
          awaitsSourceReview: awaitsSourceReviewSql(),
        })
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.id, input.translationKeyId),
            eq(schema.projectTranslationKeys.organizationId, input.organizationId),
            eq(schema.projectTranslationKeys.projectId, input.projectId),
          ),
        )
        .limit(1);
      if (!key || key.isHidden || key.awaitsSourceReview) {
        return { status: "saved", locales: [], repeatedLocales: [] };
      }
      if (key.sourceText !== input.sourceText) {
        return { status: "source_changed" };
      }

      const current = new Map([...before.values()].map((row) => [row.targetLocale, row] as const));
      const locked = await loadLocks({
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationKeyIds: [input.translationKeyId],
        targetLocales,
        database: tx,
      });
      const plannedAt = new Date(input.plannedAt);
      const accepted = candidates.filter((translation) => {
        const existing = current.get(translation.locale);
        const changedSincePlan = changedSinceJobStarted(existing, {
          jobId: input.jobId,
          startedAt: plannedAt,
        });
        return (
          !changedSincePlan &&
          !locked.has(lockKey(input.translationKeyId, translation.locale)) &&
          isWritable(
            existing,
            input.overwriteUnapproved,
            {
              sourceText: key.sourceText,
              sourceLocale: input.sourceLocale,
              targetLocale: translation.locale,
            },
            input.replaceRejected,
          )
        );
      });
      if (accepted.length === 0) {
        return { status: "saved", locales: [], repeatedLocales: [] };
      }
      // Someone rejected the text before it, so a person checks what replaces it, even an exact
      // memory match the project confirms.
      const writable = accepted.map((translation) =>
        input.replaceRejected && current.get(translation.locale)?.status === "rejected"
          ? { ...translation, approved: false, lock: false }
          : translation,
      );
      for (const translation of writable) {
        if (translation.approved) approvedLocales.add(translation.locale);
        if (!current.get(translation.locale)?.text.trim()) {
          addedLocales.add(translation.locale);
        }
      }

      const reviewedAt = new Date();
      const saved = await tx
        .insert(schema.projectTranslations)
        .values(
          writable.map((translation) => ({
            organizationId: input.organizationId,
            projectId: input.projectId,
            translationKeyId: input.translationKeyId,
            targetLocale: translation.locale,
            text: translation.text,
            status: translation.approved ? ("approved" as const) : ("needs_review" as const),
            provenance: "translation_job" as const,
            origin: input.origin ?? ("machine" as const),
            sourceJobId: input.jobId,
            reviewedAt: translation.approved ? reviewedAt : null,
          })),
        )
        .onConflictDoUpdate({
          target: [
            schema.projectTranslations.translationKeyId,
            schema.projectTranslations.targetLocale,
          ],
          set: {
            text: sql`excluded.text`,
            status: sql`excluded.status`,
            provenance: sql`excluded.provenance`,
            origin: sql`excluded.origin`,
            sourceJobId: sql`excluded.source_job_id`,
            reviewedAt: sql`excluded.reviewed_at`,
            reviewedByUserId: null,
            updatedAt: new Date(),
          },
        })
        .returning(projectTranslationRevisionColumns);
      const qaByLocale = new Map(
        writable.map((translation) => [translation.locale, translation.qaCheck] as const),
      );
      const qaChecks = new Map<string, TranslationRevisionQaCheck>();
      for (const row of saved) {
        const qaCheck = qaByLocale.get(row.targetLocale);
        if (qaCheck) qaChecks.set(row.id, qaCheck);
      }
      await recordProjectTranslationRevisions(tx, { before, saved, qaChecks });
      // Confirmed exact matches the project locks skip post-editing, as in a file job.
      const lockLocales = writable
        .filter((translation) => translation.approved && translation.lock)
        .map((translation) => translation.locale);
      if (lockLocales.length > 0) {
        // A job's automatic lock: no person chose it.
        await tagSyncChanges(tx, {
          actor: { actorKind: "system" },
          operationId: `job:${input.jobId}`,
        });
        await tx
          .insert(schema.projectContentEditorSegmentLocks)
          .values(
            lockLocales.map((targetLocale) => ({
              organizationId: input.organizationId,
              projectId: input.projectId,
              targetLocale,
              externalStringId: input.translationKeyId,
              lockedByUserId: null,
            })),
          )
          .onConflictDoNothing();
      }
      const locales = writable.map((translation) => translation.locale);
      const repeatedLocales = locales.filter((locale) => {
        const existing = current.get(locale);
        return existing?.sourceJobId === input.jobId && existing.origin === "machine";
      });
      return { status: "saved", locales, repeatedLocales };
    },
  );

  if (result.status !== "saved") {
    return result;
  }
  const written = result.locales;
  if (written.length > 0 && input.activity?.sourcePath) {
    for (const nextStatus of ["needs_review", "approved"] as const) {
      const locales = written.filter(
        (locale) => approvedLocales.has(locale) === (nextStatus === "approved"),
      );
      if (locales.length === 0) continue;
      await enqueueAgentTranslationActivities({
        jobId: input.jobId,
        modelId: input.activity.modelId,
        nextStatus,
        organizationId: input.organizationId,
        projectId: input.projectId,
        segmentId: input.translationKeyId,
        sourcePath: input.activity.sourcePath,
        translations: locales.map((targetLocale) => ({
          change: addedLocales.has(targetLocale) ? ("added" as const) : ("updated" as const),
          targetLocale,
        })),
      });
    }
  }
  return result;
}

type KeyMemoryMatch = { text: string; score: number };

/**
 * The memory's closest entry for each of a job's strings in one language, by translation key id,
 * found once for the whole job: only entries scoring at least the job's memory threshold.
 * `sourceText` is the text the match was scored for: a batch drops a match whose string's source
 * changed since, rather than write a translation of the old text.
 */
export type KeyMemoryFuzzyMatches = Record<string, MemoryMatch & { sourceText?: string }>;

/**
 * Finds the fuzzy memory matches of every planned string that needs `targetLocale`, in one read of
 * the memory. Batches then reuse them instead of each rescanning the memory. A lookup that fails
 * finds none, and the batches still reuse exact matches.
 */
export async function findKeyTranslationMemoryFuzzyMatches(input: {
  jobId: string;
  projectId: string;
  organizationId: string;
  sourceLocale: string;
  targetLocale: string;
  memoryThreshold: number;
  items: KeyTranslationJobPlan["items"];
}): Promise<KeyMemoryFuzzyMatches> {
  if (input.memoryThreshold >= EXACT_MEMORY_MATCH_SCORE) {
    return {};
  }
  const keyIds = input.items
    .filter((item) => item.targetLocales.includes(input.targetLocale))
    .map((item) => item.translationKeyId);
  if (keyIds.length === 0) {
    return {};
  }
  try {
    const keys = schema.projectTranslationKeys;
    const rows: Array<{ id: string; sourceText: string }> = [];
    for (let start = 0; start < keyIds.length; start += KEY_SOURCE_LOOKUP_BATCH_SIZE) {
      rows.push(
        ...(await db
          .select({ id: keys.id, sourceText: keys.sourceText })
          .from(keys)
          .where(
            and(
              eq(keys.organizationId, input.organizationId),
              eq(keys.projectId, input.projectId),
              eq(keys.isHidden, false),
              inArray(keys.id, keyIds.slice(start, start + KEY_SOURCE_LOOKUP_BATCH_SIZE)),
            ),
          )),
      );
    }
    const matches = await findFileTranslationMemoryFuzzyMatches({
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId: input.jobId,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
      sourceTexts: rows.map((row) => row.sourceText),
      memoryThreshold: input.memoryThreshold,
    });
    const byKey: KeyMemoryFuzzyMatches = {};
    for (const row of rows) {
      const match = matches.get(row.sourceText);
      if (match) byKey[row.id] = { ...match, sourceText: row.sourceText };
    }
    return byKey;
  } catch (error) {
    console.warn("[key-translation-job] translation memory fuzzy lookup failed", {
      jobId: input.jobId,
      targetLocale: input.targetLocale,
      error: safeErrorMessage(error),
    });
    return {};
  }
}

/**
 * The memory's text for each string and language of the batch, keyed by `lockKey`: exact matches,
 * and with a threshold under 100 the closest entry scoring at least it, as a file job reuses them.
 * A match that breaks one of the file's custom placeholders is left for the model. A lookup that
 * fails leaves its language to the model.
 */
async function findKeyMemoryMatches(input: {
  organizationId: string;
  jobId: string;
  projectId: string;
  sourceLocale: string;
  memoryThreshold: number;
  /** Fuzzy matches found once for the job, by language. Missing, each lookup scans the memory. */
  fuzzyMatches?: Record<string, KeyMemoryFuzzyMatches>;
  items: KeyTranslationJobPlan["items"];
  keysById: ReadonlyMap<
    string,
    {
      id: string;
      key: string;
      context: string | null;
      sourceText: string;
      isHidden: boolean;
      placeholderPatterns: string[] | null;
    }
  >;
}): Promise<Map<string, KeyMemoryMatch>> {
  const entriesByLocale = new Map<string, Record<string, string>>();
  // A string's memory unit is keyed by its key and context note, as approved translations are
  // promoted, so an exact match from the same string scores 101 (in context).
  const sourceContexts = Object.fromEntries(
    [...input.keysById.values()].map((key) => [
      key.id,
      { segmentKey: key.key, context: key.context },
    ]),
  );
  for (const item of input.items) {
    const key = input.keysById.get(item.translationKeyId);
    if (!key || key.isHidden || !key.sourceText.trim()) continue;
    for (const locale of item.targetLocales) {
      const entries = entriesByLocale.get(locale) ?? {};
      entries[key.id] = key.sourceText;
      entriesByLocale.set(locale, entries);
    }
  }
  const matches = new Map<string, KeyMemoryMatch>();
  for (const [targetLocale, sourceEntries] of entriesByLocale) {
    try {
      const reuse = await reuseFileTranslationMemoryEntries({
        organizationId: input.organizationId,
        projectId: input.projectId,
        jobId: input.jobId,
        sourceLocale: input.sourceLocale,
        targetLocale,
        sourceEntries,
        sourceContexts,
        memoryThreshold: input.memoryThreshold,
        fuzzyMatches: input.fuzzyMatches
          ? fuzzyMatchesBySourceText(sourceEntries, input.fuzzyMatches[targetLocale] ?? {})
          : undefined,
      });
      for (const [translationKeyId, text] of Object.entries(reuse.prefilled)) {
        const key = input.keysById.get(translationKeyId);
        if (!key || findCustomPlaceholderMismatch(key.sourceText, text, key.placeholderPatterns)) {
          continue;
        }
        matches.set(lockKey(translationKeyId, targetLocale), {
          text,
          score: reuse.scoresByKey[translationKeyId] ?? 0,
        });
      }
    } catch (error) {
      console.warn("[key-translation-job] translation memory lookup failed", {
        jobId: input.jobId,
        targetLocale,
        error: safeErrorMessage(error),
      });
    }
  }
  return matches;
}

/**
 * Source characters of a key job's strings, once per language each still needs, without exact
 * memory matches: what the job is expected to send to a machine translation engine. A project that
 * also reuses fuzzy matches sends less.
 */
export async function countKeyJobCharacters(input: {
  organizationId: string;
  jobId: string;
  projectId: string;
  sourceLocale: string;
  pretranslation?: PretranslationPolicy;
  items: KeyTranslationJobPlan["items"];
}): Promise<number> {
  if (input.pretranslation?.aiFill === false) return 0;
  const keys = schema.projectTranslationKeys;
  let characters = 0;
  for (let start = 0; start < input.items.length; start += KEY_SOURCE_LOOKUP_BATCH_SIZE) {
    const items = input.items.slice(start, start + KEY_SOURCE_LOOKUP_BATCH_SIZE);
    const rows = await db
      .select({
        id: keys.id,
        key: keys.key,
        context: keys.context,
        sourceText: keys.sourceText,
        isHidden: keys.isHidden,
        placeholderPatterns: effectivePlaceholderPatternsSql(
          schema.repositorySourceFiles.placeholderPatterns,
          keys.projectId,
        ),
      })
      .from(keys)
      .leftJoin(
        schema.repositorySourceFiles,
        eq(schema.repositorySourceFiles.id, keys.repositorySourceFileId),
      )
      .where(
        and(
          eq(keys.organizationId, input.organizationId),
          eq(keys.projectId, input.projectId),
          inArray(
            keys.id,
            items.map((item) => item.translationKeyId),
          ),
        ),
      );
    const keysById = new Map(rows.map((row) => [row.id, row] as const));
    const matches = await findKeyMemoryMatches({
      ...input,
      items,
      memoryThreshold: EXACT_MEMORY_MATCH_SCORE,
      keysById,
    });
    for (const item of items) {
      const key = keysById.get(item.translationKeyId);
      if (!key || key.isHidden || !key.sourceText.trim()) continue;
      const languages = item.targetLocales.filter(
        (locale) => !matches.has(lockKey(key.id, locale)),
      ).length;
      characters += languages * countRunes(key.sourceText);
    }
  }
  return characters;
}

/**
 * The job's fuzzy matches for these strings, keyed by source text as the memory store reads them.
 * A match scored for a source text other than the string's current one (the source changed after
 * the job's fuzzy lookup, or the match predates `sourceText`) is dropped, so the string goes to
 * the model instead of getting the old text's translation.
 */
function fuzzyMatchesBySourceText(
  sourceEntries: Record<string, string>,
  byKey: KeyMemoryFuzzyMatches,
): Map<string, MemoryMatch> {
  const bySourceText = new Map<string, MemoryMatch>();
  for (const [translationKeyId, sourceText] of Object.entries(sourceEntries)) {
    const match = byKey[translationKeyId];
    if (!match || match.sourceText !== sourceText) continue;
    bySourceText.set(sourceText, { score: match.score, normalizedText: match.normalizedText });
  }
  return bySourceText;
}

/**
 * Most words a string may have for its bound screenshot to go with its translation. Short UI
 * strings ("Save", "Home", "Sign in") are the ones whose meaning the text alone leaves open.
 */
export const VISUAL_CONTEXT_MAX_SOURCE_WORDS = 3;

/** Whether a string is short enough for its screenshot to go with its translation. */
export function isShortUiString(sourceText: string, sourceLocale: string): boolean {
  const words = countSourceWords(sourceText, sourceLocale);
  return words > 0 && words <= VISUAL_CONTEXT_MAX_SOURCE_WORDS;
}

/** Most characters of saved repository context sent with a string, so prompts stay small. */
export const MAX_REPOSITORY_CONTEXT_PROMPT_LENGTH = 2000;

/**
 * The string's own note, then what the repository agent found about where it is used, cut to
 * `MAX_REPOSITORY_CONTEXT_PROMPT_LENGTH` characters.
 */
export function joinStringContext(
  note: string | null | undefined,
  repositoryContext: string | null | undefined,
): string | null {
  const repository = repositoryContext?.trim();
  const capped =
    repository && repository.length > MAX_REPOSITORY_CONTEXT_PROMPT_LENGTH
      ? `${repository.slice(0, MAX_REPOSITORY_CONTEXT_PROMPT_LENGTH).trimEnd()}…`
      : repository;
  const parts = [
    note?.trim(),
    capped ? `Where this string is used in the product:\n${capped}` : null,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join("\n\n") : null;
}

/**
 * Fills a batch of the job's strings from the translation memory, then translates the rest through
 * the string job's path (context builder and the workspace's model), one model call per string for
 * all the languages it needs, and saves each result as it arrives. The project's pre-translation
 * settings decide how close a memory match must be, which exact matches are approved and locked,
 * and whether the model fills what the memory did not; off, those strings stay empty for people. Each answer passes the accept checks (`accept-translations.ts`);
 * languages that came back unusable or failed a check get one retry with the problems described.
 * With Lara there is no retry, as it takes no feedback and each request is paid for.
 * A string that fails counts as failed in its languages; the others carry on.
 */
export async function translateKeyBatch(input: {
  /** The model for all the batch's languages; the workspace's setting when missing. */
  model?: TranslationModelChoice | null;
  jobId: string;
  workflowRunId: string;
  plannedAt: string;
  projectId: string;
  organizationId: string;
  sourceLocale: string;
  overwriteUnapproved: boolean;
  replaceRejected?: boolean;
  knowledgeMemoryEnabled: boolean;
  /** Drops a retry that still breaks a glossary term instead of saving it for review. */
  strictTerminology?: boolean;
  /** The plan's pre-translation settings; the defaults for plans stored before them. */
  pretranslation?: PretranslationPolicy;
  /**
   * The memory's fuzzy matches for the batch's strings by language, found once for the job.
   * Missing on runs started before they were, when the batch scans the memory itself.
   */
  fuzzyMatches?: Record<string, KeyMemoryFuzzyMatches>;
  recordProvenance: boolean;
  /** The languages this model translates, when the job uses other models for the rest. */
  provenanceLocales?: string[];
  items: KeyTranslationJobPlan["items"];
  /** Whether bound screenshots go with short strings; the workspace flag by default. Tests replace it. */
  visualContextEnabled?: (input: { organizationId: string }) => Promise<boolean>;
  /** Loads the screenshot each string is bound to; tests replace it. */
  loadVisualContext?: QeLoadVisualContext;
}): Promise<KeyTranslationBatchResult> {
  const result: KeyTranslationBatchResult = { translated: {}, failed: {}, tokenUsage: null };
  const countFailed = (
    locales: string[],
    causeOf: FailureCause | ((locale: string) => FailureCause),
  ) => {
    for (const locale of locales) {
      const cause = typeof causeOf === "string" ? causeOf : causeOf(locale);
      result.failed[locale] = (result.failed[locale] ?? 0) + 1;
      result.failureCounts = {
        ...result.failureCounts,
        [locale]: sumFailureCounts([result.failureCounts?.[locale], { [cause]: 1 }]),
      };
    }
  };
  // The string's source changed while the job ran: its texts were made from the old one.
  const countStale = (translationKeyId: string, locales: string[]) => {
    console.warn("[key-translation-job] source changed mid-run; translations not saved", {
      jobId: input.jobId,
      translationKeyId,
    });
    for (const locale of locales) {
      result.stale = { ...result.stale, [locale]: (result.stale?.[locale] ?? 0) + 1 };
    }
  };
  if (input.items.length === 0) {
    return result;
  }
  if (!(await ownsJob(db, input))) {
    return { ...result, stopped: true };
  }

  const keys = schema.projectTranslationKeys;
  const files = schema.repositorySourceFiles;
  const keyRows = await db
    .select({
      id: keys.id,
      key: keys.key,
      branchName: keys.branchName,
      sourceText: keys.sourceText,
      context: keys.context,
      maxLength: keys.maxLength,
      isHidden: keys.isHidden,
      sourcePath: files.sourcePath,
      messageFormat: files.messageFormat,
      placeholderPatterns: effectivePlaceholderPatternsSql(
        files.placeholderPatterns,
        keys.projectId,
      ),
    })
    .from(keys)
    .leftJoin(files, eq(files.id, keys.repositorySourceFileId))
    .where(
      and(
        eq(keys.organizationId, input.organizationId),
        eq(keys.projectId, input.projectId),
        inArray(
          keys.id,
          input.items.map((item) => item.translationKeyId),
        ),
      ),
    );
  const keysById = new Map(keyRows.map((row) => [row.id, row] as const));
  const policy: PretranslationPolicy = input.pretranslation ?? {
    ...DEFAULT_PRETRANSLATION_POLICY,
    strictTerminology: input.strictTerminology === true,
  };
  const strictTerminology = policy.strictTerminology;

  const memoryMatches = await findKeyMemoryMatches({
    organizationId: input.organizationId,
    jobId: input.jobId,
    projectId: input.projectId,
    sourceLocale: input.sourceLocale,
    memoryThreshold: policy.memoryThreshold,
    fuzzyMatches: input.fuzzyMatches,
    items: input.items,
    keysById,
  });
  await mapWithConcurrency(input.items, KEY_TRANSLATION_CONCURRENCY, async (item) => {
    const key = keysById.get(item.translationKeyId);
    if (result.stopped || !key || key.isHidden) return;
    const matched = item.targetLocales.flatMap((locale) => {
      const match = memoryMatches.get(lockKey(key.id, locale));
      return match ? [{ locale, ...match }] : [];
    });
    if (matched.length === 0) return;
    try {
      const saved = await persistKeyJobTranslations({
        organizationId: input.organizationId,
        projectId: input.projectId,
        jobId: input.jobId,
        workflowRunId: input.workflowRunId,
        plannedAt: input.plannedAt,
        translationKeyId: key.id,
        sourceText: key.sourceText,
        sourceLocale: input.sourceLocale,
        overwriteUnapproved: input.overwriteUnapproved,
        replaceRejected: input.replaceRejected,
        translations: matched.map((match) => {
          const approved = policy.confirmExactMatches && isConfirmableMemoryMatchScore(match.score);
          return {
            locale: match.locale,
            text: match.text,
            approved,
            lock: approved && policy.lockExactMatches,
          };
        }),
        activity: { modelId: null, sourcePath: key.sourcePath },
        origin: "memory",
      });
      if (saved.status === "stopped") {
        result.stopped = true;
        return;
      }
      if (saved.status === "source_changed") {
        countStale(
          key.id,
          matched.map((match) => match.locale),
        );
        return;
      }
      const written = saved.locales;
      for (const locale of written) {
        result.translated[locale] = (result.translated[locale] ?? 0) + 1;
        result.memory = { ...result.memory, [locale]: (result.memory?.[locale] ?? 0) + 1 };
      }
      if (written.length > 0) {
        await recordTranslationJobKeyInputs({
          jobId: input.jobId,
          translationKeyId: key.id,
          targetLocales: written,
          inputFor: (targetLocale) => ({
            memoryMatchScore: matched.find(({ locale }) => locale === targetLocale)?.score ?? 0,
          }),
        });
        await recordKeyTranslationCompletions({
          organizationId: input.organizationId,
          jobId: input.jobId,
          translationKeyId: key.id,
          sourceText: key.sourceText,
          locales: written,
          source: "memory",
        });
      }
    } catch (error) {
      console.warn("[key-translation-job] memory translation save failed", {
        jobId: input.jobId,
        translationKeyId: item.translationKeyId,
        error: safeErrorMessage(error),
      });
      countFailed(
        matched.map((match) => match.locale),
        "translation_save_failed",
      );
    }
  });
  if (result.stopped) {
    return result;
  }

  // What the memory did not fill goes to the model, or with AI fill off stays empty for people:
  // neither translated nor failed.
  const modelItems = policy.aiFill
    ? input.items.flatMap((item) => {
        const rest = item.targetLocales.filter(
          (locale) => !memoryMatches.has(lockKey(item.translationKeyId, locale)),
        );
        return rest.length > 0 ? [{ ...item, targetLocales: rest }] : [];
      })
    : [];
  if (modelItems.length === 0) {
    return result;
  }

  // Context the repository agent saved for these strings (CAT editor lookups and the Find string
  // context workflow step), added after the string's own note.
  const repositoryContexts = await listCachedProjectStringRepositoryContexts({
    organizationId: input.organizationId,
    projectId: input.projectId,
    strings: keyRows.flatMap((row) =>
      row.sourcePath
        ? [
            {
              branchName: row.branchName,
              sourcePath: row.sourcePath,
              stringKey: row.key,
              sourceText: row.sourceText,
            },
          ]
        : [],
    ),
  });

  const generator = await new OrganizationModelResolver().resolve(
    input.projectId,
    input.organizationId,
    input.model,
  );
  if (!generator.ok) {
    // The workspace's model can't be reached; no call was made for this batch.
    countFailed(
      modelItems.flatMap((item) => item.targetLocales),
      "locale_prepare_failed",
    );
    return result;
  }
  const visualContexts = await loadShortStringVisualContexts({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceLocale: input.sourceLocale,
    keys: modelItems.flatMap((item) => {
      const key = keysById.get(item.translationKeyId);
      return key && !key.isHidden ? [key] : [];
    }),
    // A workspace model that takes no images (some BYOK models) gets the strings alone.
    enabled: generator.acceptsImages
      ? (input.visualContextEnabled ?? resolveWorkspaceTranslateVisualContextFlag)
      : async () => false,
    load: input.loadVisualContext ?? loadQeVisualContext,
  });
  const modelFailureCause = (error: unknown): FailureCause => {
    const cause = classifyModelFailure(error);
    return generator.credentialSource === "byok" ? workspaceKeyFailureCause(cause) : cause;
  };
  const contextBuilder = new TranslationContextBuilder();
  let provenancePending = input.recordProvenance;

  await mapWithConcurrency(modelItems, KEY_TRANSLATION_CONCURRENCY, async (item) => {
    const key = keysById.get(item.translationKeyId);
    if (result.stopped || !key || key.isHidden || !key.sourceText.trim()) {
      return;
    }
    // Why a language has no accepted text, from its last answer.
    const causes = new Map<string, FailureCause>();
    const causeOf = (locale: string) => causes.get(locale) ?? "no_answer";
    // What a thrown error stopped: each stage fails for its own reason.
    let stage: "prepare" | "translate" | "save" = "prepare";
    try {
      const stringNote = joinStringContext(
        key.context,
        key.sourcePath
          ? repositoryContexts.get(stringContextKey(key.branchName, key.sourcePath, key.key))
          : null,
      );
      const stringContext = joinInstructions(
        stringNote,
        // The file's custom placeholders (`⟦AMOUNT1⟧`), so the model copies them; the accept
        // checks reject an answer that drops, changes or adds one.
        customPlaceholderInstructions([key.sourceText], key.placeholderPatterns),
      );
      const context = await contextBuilder.build(
        input.projectId,
        {
          sourceText: key.sourceText,
          sourceLocale: input.sourceLocale,
          targetLocales: item.targetLocales,
          translationKeyId: key.id,
          ...(stringContext ? { context: stringContext } : {}),
          ...(key.maxLength ? { maxLength: key.maxLength } : {}),
        },
        undefined,
        {
          knowledgeMemoryEnabled: input.knowledgeMemoryEnabled,
          translationMemoryMatchResolution: defaultTranslationMemoryMatchResolution,
        },
      );
      if (!context.ok) {
        console.warn("[key-translation-job] translation context could not be built", {
          jobId: input.jobId,
          translationKeyId: item.translationKeyId,
        });
        countFailed(item.targetLocales, "locale_prepare_failed");
        return;
      }
      if (provenancePending) {
        provenancePending = false;
        await recordModelGenerationProvenance(
          input.jobId,
          generator.engine === "machine_translation"
            ? machineTranslationProvenance(generator.modelId, generator.credentialSource)
            : {
                model: generationModelFromGatewayId(generator.modelId, generator.credentialSource),
                ...context.use,
                customInstructions: false,
              },
          input.provenanceLocales,
        );
      }

      const request = context.context.toStringTranslationInput(
        generator.project.name,
        generator.project.translationContext,
      );
      const accepted = new Map<string, string>();
      const acceptedChecks = new Map<string, TranslationRevisionQaCheck | null>();
      let laraCharacters: LaraCharacters | undefined;
      // Dropped for the rest of the string once a call with it fails, so a model that refuses
      // images still translates the string from its text.
      let visualContext = visualContexts.get(key.id) ?? null;
      const callModel = async (
        jobRequest: Omit<Parameters<typeof generator.translateStringJob>[0], "visualContext">,
      ) => {
        if (!visualContext) return generator.translateStringJob({ ...jobRequest, visualContext });
        try {
          return await generator.translateStringJob({ ...jobRequest, visualContext });
        } catch (error) {
          if (error instanceof StringTranslationOutputError) throw error;
          console.warn("[key-translation-job] call with screenshot failed; retrying on text", {
            jobId: input.jobId,
            translationKeyId: item.translationKeyId,
            cause: modelFailureCause(error),
          });
          visualContext = null;
          return generator.translateStringJob({ ...jobRequest, visualContext: null });
        }
      };
      // Calls the model for some of the string's languages, keeps the answers that pass the
      // checks, and returns the problems of those worth a retry. On the retry an answer whose
      // only problem is a glossary term is kept for review, unless the project's terminology is
      // strict.
      const translate = async (targetLocales: string[], retryContext?: string) => {
        const lastAttempt = Boolean(retryContext) || generator.engine === "machine_translation";
        let translation: StringTranslationJobResult;
        const retry = new Map<string, string[]>();
        try {
          const call = callModel({
            ...request,
            checkedByCaller: true,
            origin: {
              flow: "string_job",
              key: key.key,
              organizationId: input.organizationId,
              projectId: input.projectId,
              jobId: input.jobId,
            },
            jobInput: {
              ...request.jobInput,
              targetLocales,
              ...(retryContext ? { context: retryContext } : {}),
            },
          });
          translation = await reportingEveryEngineFailure(call);
        } catch (error) {
          if (!(error instanceof StringTranslationOutputError)) throw error;
          // The call was made, so its tokens count, and the languages that came back fine are kept.
          console.warn("[key-translation-job] part of a string translation was unusable", {
            jobId: input.jobId,
            translationKeyId: item.translationKeyId,
            problemCount: error.localeProblems.size,
          });
          translation = {
            translations: error.validTranslations,
            tokenUsage: error.tokenUsage,
            failures: [...error.failures],
          };
          for (const [locale, problem] of error.localeProblems) {
            if (!targetLocales.includes(locale)) continue;
            retry.set(locale, [problem]);
            causes.set(locale, error.causeFor(locale));
          }
        }
        result.tokenUsage = addTokenUsage(result.tokenUsage, translation.tokenUsage);

        const answers = translation.translations.filter(
          (entry) => targetLocales.includes(entry.locale) && entry.text.trim() !== "",
        );
        // The engine already asked for these again.
        const failed = new Set(translation.failures?.map(({ locale }) => locale));
        for (const locale of targetLocales) {
          if (
            !failed.has(locale) &&
            !retry.has(locale) &&
            !answers.some((entry) => entry.locale === locale)
          ) {
            retry.set(locale, [NO_TRANSLATION_PROBLEM]);
            causes.set(locale, "empty_answer");
          }
        }
        for (const failure of translation.failures ?? []) {
          causes.set(failure.locale, failure.cause);
        }
        laraCharacters = translation.laraCharacters;
        const checks = await Promise.all(
          answers.map((entry) =>
            checkTranslation({
              sourceText: key.sourceText,
              translatedText: entry.text,
              sourceLocale: input.sourceLocale,
              targetLocale: entry.locale,
              glossaryTerms: context.context.glossaryTerms,
              sourcePath: key.sourcePath,
              messageFormat: key.messageFormat,
              placeholderPatterns: key.placeholderPatterns,
            }),
          ),
        );
        answers.forEach((entry, index) => {
          const check = checks[index]!;
          if (check.ok || (lastAttempt && !check.blocking && !strictTerminology)) {
            accepted.set(entry.locale, entry.text);
            acceptedChecks.set(entry.locale, jobRevisionQaCheck(check));
            return;
          }
          causes.set(
            entry.locale,
            check.blocking && !check.copy ? "validation_failed" : "answer_rejected",
          );
          if (!lastAttempt) {
            retry.set(entry.locale, check.problems);
            return;
          }
          // The answer's text and problems can hold customer text, so only the reason is logged.
          console.warn("[key-translation-job] answer rejected on the last attempt", {
            jobId: input.jobId,
            translationKeyId: item.translationKeyId,
            locale: entry.locale,
            reason: check.copy
              ? "copy_of_source"
              : check.blocking
                ? "failed_checks"
                : "strict_terminology",
          });
        });
        return retry;
      };

      stage = "translate";
      const retry = await translate(item.targetLocales);
      const firstAccepted = new Set(accepted.keys());
      if (retry.size > 0 && generator.engine === "llm") {
        // No retry call once the job is no longer this run's, so Cancel stops the work.
        if (result.stopped || !(await ownsJob(db, input))) {
          result.stopped = true;
          return;
        }
        // Whatever the retry gets wrong again stays failed; a retry that errors keeps what passed.
        await translate(
          [...retry.keys()],
          withRetryFeedback(request.jobInput.context, retry),
        ).catch((error: unknown) => {
          const cause = modelFailureCause(error);
          for (const locale of retry.keys()) causes.set(locale, cause);
          console.warn("[key-translation-job] retry of a string translation failed", {
            jobId: input.jobId,
            translationKeyId: item.translationKeyId,
            cause,
          });
        });
      }

      stage = "save";

      const saved = await persistKeyJobTranslations({
        organizationId: input.organizationId,
        projectId: input.projectId,
        jobId: input.jobId,
        workflowRunId: input.workflowRunId,
        plannedAt: input.plannedAt,
        translationKeyId: key.id,
        sourceText: key.sourceText,
        sourceLocale: input.sourceLocale,
        overwriteUnapproved: input.overwriteUnapproved,
        replaceRejected: input.replaceRejected,
        translations: [...accepted].map(([locale, text]) => ({
          locale,
          text,
          qaCheck: acceptedChecks.get(locale) ?? null,
        })),
        activity: { modelId: generator.modelId, sourcePath: key.sourcePath },
      });
      if (saved.status === "stopped") {
        result.stopped = true;
        return;
      }
      if (saved.status === "source_changed") {
        // Answers made from the old source are dropped; what failed still counts as failed.
        countStale(key.id, [...accepted.keys()]);
        countFailed(
          item.targetLocales.filter((locale) => !accepted.has(locale)),
          causeOf,
        );
        return;
      }
      const written = saved.locales;
      await recordTranslationJobKeyInputs({
        jobId: input.jobId,
        translationKeyId: key.id,
        targetLocales: written,
        inputFor: (targetLocale) =>
          translationJobKeyInput({
            sourceText: key.sourceText,
            targetLocale,
            model: generationModelFromGatewayId(generator.modelId, generator.credentialSource),
            engine: generator.engine,
            context: context.context,
            guidelines: context.use.guidelines,
            projectContext: generator.project.translationContext,
            stringContext: stringNote,
            screenshot: visualContext !== null,
            retried: !firstAccepted.has(targetLocale),
          }),
      });
      for (const locale of written) {
        result.translated[locale] = (result.translated[locale] ?? 0) + 1;
      }
      const billed = keepLaraLocales(
        laraCharacters,
        (locale) => written.includes(locale) && !saved.repeatedLocales.includes(locale),
      );
      if (billed) {
        result.laraCharacters = mergeLaraCharacters(result.laraCharacters ?? {}, billed);
      }
      // Recorded right after the save, so a step that dies later loses no finished strings.
      if (written.length > 0) {
        await recordKeyTranslationCompletions({
          organizationId: input.organizationId,
          jobId: input.jobId,
          translationKeyId: key.id,
          sourceText: key.sourceText,
          locales: written,
        });
      }
      // A language with no accepted text failed; one kept because someone wrote it meanwhile did not.
      countFailed(
        item.targetLocales.filter((locale) => !accepted.has(locale)),
        causeOf,
      );
    } catch (error) {
      const cause =
        stage === "translate"
          ? modelFailureCause(error)
          : stage === "save"
            ? "translation_save_failed"
            : "locale_prepare_failed";
      console.warn("[key-translation-job] string translation failed", {
        jobId: input.jobId,
        translationKeyId: item.translationKeyId,
        stage,
        cause,
        errorName: error instanceof Error ? error.name : "unknown error",
      });
      countFailed(item.targetLocales, cause);
    }
  });

  return result;
}

/**
 * The screenshots bound to the batch's short strings, by key id, when the workspace sends them. Uses
 * QA's loader and limits (5 MB inline, 32 screenshots a step); a string without a readable
 * screenshot is translated on text alone, and so is every string when loading fails.
 */
async function loadShortStringVisualContexts(input: {
  organizationId: string;
  projectId: string;
  sourceLocale: string;
  keys: ReadonlyArray<{ id: string; sourceText: string }>;
  enabled: (input: { organizationId: string }) => Promise<boolean>;
  load: QeLoadVisualContext;
}): Promise<Map<string, StringTranslationVisualContext>> {
  const short = input.keys.filter((key) => isShortUiString(key.sourceText, input.sourceLocale));
  if (short.length === 0) return new Map();
  try {
    if (!(await input.enabled({ organizationId: input.organizationId }))) return new Map();
    return await input.load({
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyIds: short.map((key) => key.id),
    });
  } catch (error) {
    console.warn("[key-translation-job] screenshots could not be loaded", {
      projectId: input.projectId,
      error: error instanceof Error ? error.name : "unknown error",
    });
    return new Map();
  }
}

/**
 * Records a string's saved languages for Reports as automated work, the model's or the memory's:
 * no person's cost.
 */
async function recordKeyTranslationCompletions(input: {
  organizationId: string;
  jobId: string;
  translationKeyId: string;
  sourceText: string;
  locales: string[];
  source?: "ai" | "memory";
}) {
  for (const targetLocale of input.locales) {
    try {
      await recordCompletions({
        organizationId: input.organizationId,
        jobId: input.jobId,
        targetLocale,
        sourceEntries: { [input.translationKeyId]: input.sourceText },
        provenance: "automated",
        source: input.source ?? "ai",
      });
    } catch (error) {
      console.warn("[key-translation-job] Reports completion failed", {
        jobId: input.jobId,
        translationKeyId: input.translationKeyId,
        error: safeErrorMessage(error),
      });
    }
  }
}

/**
 * Records for Reports the strings the job will translate, in each language, with their words and
 * match bands, as a file translation job does for its file when it starts. A no-op while Reports
 * is off; never throws.
 */
export async function captureKeyTranslationAnalysis(input: {
  jobId: string;
  projectId: string;
  organizationId: string;
  sourceLocale: string;
  items: KeyTranslationJobPlan["items"];
}) {
  if (input.items.length === 0) return;
  try {
    await recordKeyTranslationAnalysis(input);
  } catch (error) {
    console.warn("[key-translation-job] Reports analysis failed", {
      jobId: input.jobId,
      error: safeErrorMessage(error),
    });
  }
}

async function recordKeyTranslationAnalysis(
  input: Parameters<typeof captureKeyTranslationAnalysis>[0],
) {
  const keys = await db
    .select({
      id: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      context: schema.projectTranslationKeys.context,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        inArray(
          schema.projectTranslationKeys.id,
          input.items.map((item) => item.translationKeyId),
        ),
      ),
    );
  const sourceTextById = new Map(keys.map((key) => [key.id, key.sourceText] as const));
  const segmentContexts = Object.fromEntries(
    keys.map((key) => [key.id, { segmentKey: key.key, context: key.context }] as const),
  );
  const entriesByLocale = new Map<string, Record<string, string>>();
  for (const item of input.items) {
    const sourceText = sourceTextById.get(item.translationKeyId);
    if (!sourceText?.trim()) continue;
    for (const locale of item.targetLocales) {
      let entries = entriesByLocale.get(locale);
      if (!entries) {
        entries = {};
        entriesByLocale.set(locale, entries);
      }
      entries[item.translationKeyId] = sourceText;
    }
  }
  for (const [targetLocale, sourceEntries] of entriesByLocale) {
    await captureAnalysis({
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId: input.jobId,
      sourceLocale: input.sourceLocale,
      targetLocale,
      sourceEntries,
      segmentContexts,
    });
  }
}

/**
 * Marks the job succeeded and charges it once: the reserved translation job and the tokens of
 * every model call. A job that made no model call is not charged. Returns `completed: false`,
 * charging nothing, when the job no longer runs under this workflow run (cancelled meanwhile).
 */
export async function completeKeyTranslationJob(input: {
  jobId: string;
  projectId: string;
  workflowRunId: string;
  organizationId: string;
  outcome: KeyTranslationJobOutcome;
  tokenUsage: KeyTranslationTokenUsage | null;
  otherModelUsage?: KeyTranslationTokenUsage[];
  laraCharacters?: LaraCharacters;
  madeModelCalls: boolean;
}): Promise<{ completed: boolean }> {
  const updated = await db.transaction(async (tx) => {
    const [job] = await updateJobs(tx, {
      set: {
        status: "succeeded",
        outcomePayload: input.outcome,
        lastError: null,
        completedAt: new Date(),
      },
      where: and(
        eq(schema.jobs.kind, "translation"),
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.projectId, input.projectId),
        eq(schema.jobs.workflowRunId, input.workflowRunId),
      ),
      returning: { id: schema.jobs.id },
    });
    if (job) await billLaraUsage(tx, keyJobLaraUsage(input));
    return job;
  });
  if (!updated) {
    return { completed: false };
  }
  // As for a file job: a fixed fee set on the task is charged and its days are worked out again.
  await captureJobStatus({ jobId: input.jobId, status: "succeeded" });
  if (!input.madeModelCalls) {
    return { completed: true };
  }

  const operationKey = `job:${input.jobId}:translation_jobs`;
  const trackUsageResult = await completeAndTrackBillableUsage({
    organizationId: input.organizationId,
    operationKey,
    autumnEventName: "translation_job.completed",
    unit: "job",
    meter: { lineItemId: "ai.translate.tokens" },
    tokenUsage: input.tokenUsage,
    aiCreditModelId: input.tokenUsage?.modelId,
    aiCreditCredentialSource: input.tokenUsage?.credentialSource,
    otherModelUsage: input.otherModelUsage,
    jobId: input.jobId,
    aiCreditSource: "translation_job_complete",
  });
  if (isErr(trackUsageResult)) {
    console.error("[key-translation-job] Autumn usage tracking failed after job succeeded", {
      jobId: input.jobId,
      operationKey,
      error: formatUsageControlError(trackUsageResult.error),
    });
  }
  return { completed: true };
}

function keyJobLaraUsage(input: {
  jobId: string;
  projectId?: string;
  workflowRunId: string;
  organizationId: string;
  laraCharacters?: LaraCharacters;
}) {
  return {
    organizationId: input.organizationId,
    workKey: `job:${input.jobId}:run:${input.workflowRunId}`,
    characters: input.laraCharacters,
    projectId: input.projectId,
    jobId: input.jobId,
  };
}

/**
 * Charges the AI tokens of a run that ends without succeeding although its model calls answered:
 * every answer failed the checks, or the job was cancelled while it ran. With Lara it charges the
 * translations the run saved. The job itself is not charged; each run is charged once.
 */
export async function chargeFailedKeyTranslationRun(input: {
  jobId: string;
  workflowRunId: string;
  organizationId: string;
  projectId?: string;
  tokenUsage: KeyTranslationTokenUsage | null;
  otherModelUsage?: KeyTranslationTokenUsage[];
  laraCharacters?: LaraCharacters;
  reason?: "failed" | "cancelled";
}) {
  await billLaraUsage(db, keyJobLaraUsage(input));
  const parentOperationKey = `job:${input.jobId}:run:${input.workflowRunId}`;
  const usages = [
    ...(input.tokenUsage ? [input.tokenUsage] : []),
    ...(input.otherModelUsage ?? []),
  ];
  for (const [index, tokenUsage] of usages.entries()) {
    const result = await trackAiCreditUsageInAutumn({
      organizationId: input.organizationId,
      parentOperationKey,
      ...(index > 0 ? { operationKeySuffix: modelUsageKeySuffix(tokenUsage) } : {}),
      tokenUsage,
      meter: { lineItemId: "ai.translate.tokens" },
      source: input.reason === "cancelled" ? "translation_job_cancelled" : "translation_job_failed",
      modelId: tokenUsage.modelId,
      credentialSource: tokenUsage.credentialSource,
      jobId: input.jobId,
    });
    if (isErr(result)) {
      console.error("[key-translation-job] AI credit tracking failed for an unfinished run", {
        jobId: input.jobId,
        reason: input.reason ?? "failed",
        operationKey: parentOperationKey,
        error: formatUsageControlError(result.error),
      });
    }
  }
}
