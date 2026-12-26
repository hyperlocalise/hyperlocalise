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
import { createHash } from "node:crypto";
import { and, eq, desc, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import {
  listAttachedProjectMemories,
  type AttachedProjectMemories,
} from "@/lib/memory/ensure-default-native-project-memory";
import { countSourceCharacters, countSourceWords, matchBucket } from "./word-analysis";
import {
  OPEN_TASK_STATUSES,
  type CompletionSource,
  type ReportStep,
} from "@/packages/reports/measuring-work/report-units";
import { sourceSimilarity } from "./memory-match-index";
import {
  findBestMemoryMatches,
  MemoryScoreCache,
  memoryScopeKey,
  type MemoryScope,
} from "./memory-matches";
import { paidPercent, unitCost } from "./money";
import { memoryUnavailable } from "./memory-unavailable";
import { markSummaryStrings } from "./summary";
import { reportingStart } from "./reporting-start";
import {
  memoryEntryContextKey,
  type MemoryUnitContext,
} from "@/lib/translation/memory-entry-context";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";
import {
  EXACT_MEMORY_MATCH_SCORE,
  IN_CONTEXT_MEMORY_MATCH_SCORE,
} from "@/lib/translation/memory-match-score";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";

export { getReportingStart, reportingStart } from "./reporting-start";

export { sourceSimilarity };

const REPORTING_BATCH_SIZE = 500;
/**
 * Version 3: 100 only for an exact copy of the source text (as translation reuse requires),
 * otherwise at most 99; candidates come from the in-memory bigram index on normalized text.
 */
export const MATCH_ALGORITHM_VERSION = 3;

/**
 * The rate line that prices work: from the task's own rate card, as the card was when the task
 * was priced; else from its project budget's card, as it is now. The first card found prices
 * every language, so a language it has no line for has no rate. Null when none applies.
 */
export async function resolveReportingRate(
  input: {
    organizationId: string;
    projectId: string;
    jobId?: string;
    sourceLocale: string;
    targetLocale: string;
    step: "translation" | "review";
  },
  database: DatabaseClient = db,
) {
  const [taskRate] = input.jobId
    ? await database
        .select()
        .from(schema.reportingTaskRates)
        .where(
          and(
            eq(schema.reportingTaskRates.organizationId, input.organizationId),
            eq(schema.reportingTaskRates.jobId, input.jobId),
            eq(schema.reportingTaskRates.step, input.step),
          ),
        )
    : [];
  const taskCard = cardOf(taskRate, undefined);
  if (taskCard) return rateLine(database, input, taskCard.name, taskCard.asOf);
  const [budget] = await database
    .select()
    .from(schema.reportingBudgets)
    .where(
      and(
        eq(schema.reportingBudgets.organizationId, input.organizationId),
        eq(schema.reportingBudgets.projectId, input.projectId),
      ),
    );
  const budgetCard = cardOf(undefined, budget);
  return budgetCard ? rateLine(database, input, budgetCard.name, budgetCard.asOf) : null;
}

/** The card that prices work: the task's own, as of when it was priced, else its budget's, now. */
function cardOf(
  taskRate: { id: string; rateCardName: string | null } | undefined,
  budget: { rateCardName: string | null } | undefined,
): { name: string; taskRateId?: string; asOf: SQL | null } | null {
  if (taskRate?.rateCardName)
    return {
      name: taskRate.rateCardName,
      taskRateId: taskRate.id,
      // Compared in the database: a JavaScript date drops the microseconds of the moment priced.
      asOf: sql`(select priced_at from reporting_task_rates where id = ${taskRate.id})`,
    };
  return budget?.rateCardName ? { name: budget.rateCardName, asOf: null } : null;
}

/** A card's line for a language pair and step, as of the time `asOf` reads (now when null). */
async function rateLine(
  database: DatabaseClient,
  input: {
    organizationId: string;
    sourceLocale: string;
    targetLocale: string;
    step: "translation" | "review";
  },
  name: string,
  asOf: SQL | null,
) {
  const [rate] = await database
    .select()
    .from(schema.reportingRates)
    .where(
      and(
        eq(schema.reportingRates.organizationId, input.organizationId),
        eq(schema.reportingRates.name, name),
        eq(schema.reportingRates.sourceLocale, input.sourceLocale),
        eq(schema.reportingRates.targetLocale, input.targetLocale),
        eq(schema.reportingRates.step, input.step),
        asOf ? lte(schema.reportingRates.createdAt, asOf) : undefined,
      ),
    )
    .orderBy(desc(schema.reportingRates.createdAt), desc(schema.reportingRates.id))
    .limit(1);
  // Rates are versioned rows: a line taken off the card is a newer, retired row.
  return rate && !rate.retired ? rate : null;
}

export { MemoryScoreCache };

/**
 * Scores each source text against the locale pair's approved memory entries, 0 to 100
 * (`findBestMemoryMatches`). Scores already in the cache are not worked out again.
 */
export async function scoreAgainstMemory(
  input: MemoryScope & { sourceTexts: string[] },
  options: { sliceEntries?: number; cache?: MemoryScoreCache; signal?: AbortSignal } = {},
): Promise<Map<string, number>> {
  const allTexts = [...new Set(input.sourceTexts)];
  const scores = new Map(allTexts.map((text) => [text, 0]));
  if (!input.memoryIds.length || allTexts.length === 0) return scores;
  const key = memoryScopeKey(input);
  const known = options.cache?.scores;
  const texts = known ? allTexts.filter((text) => !known.has(`${key}\u0000${text}`)) : allTexts;
  if (texts.length > 0) {
    const matches = await findBestMemoryMatches(input, texts, options);
    for (const [text, match] of matches) scores.set(text, match.score);
  }
  for (const text of allTexts) {
    const cacheKey = `${key}\u0000${text}`;
    if (known?.has(cacheKey)) scores.set(text, known.get(cacheKey)!);
    else known?.set(cacheKey, scores.get(text)!);
  }
  return scores;
}

/** Puts scores already worked out for a scope into the cache, so a capture does not redo them. */
export function rememberMemoryScores(
  cache: MemoryScoreCache,
  scope: MemoryScope,
  scores: ReadonlyMap<string, number>,
) {
  const key = memoryScopeKey(scope);
  for (const [text, score] of scores) cache.scores.set(`${key}\u0000${text}`, score);
}

/** Scores a project's source texts against its attached memories, 0 to 100, in one pass. */
export async function scoreProjectTexts(
  input: {
    organizationId?: string;
    projectId: string;
    sourceLocale: string;
    targetLocale: string;
    sourceTexts: string[];
  },
  cache: MemoryScoreCache,
  signal?: AbortSignal,
): Promise<Map<string, number>> {
  const attached = await listAttachedProjectMemories(input.projectId);
  return scoreAgainstMemory({ ...input, ...attached }, { cache, signal });
}

type AnalysisInput = {
  organizationId: string;
  projectId: string;
  jobId?: string;
  sourceLocale: string;
  targetLocale: string;
  sourceEntries: Record<string, string>;
  step?: "translation" | "review";
  billable?: boolean;
  /** When each string's work was done, by segment id; recorded instead of the write time. */
  occurredAt?: Record<string, Date>;
  /**
   * Each string's key and context note, by segment id. An exact match whose memory unit was
   * translated in the same context is recorded as in context (101).
   */
  segmentContexts?: Record<string, MemoryUnitContext>;
  /**
   * With a job, strings the project already had translated, left out of `sourceEntries`. An earlier
   * attempt of the job may have recorded them as work: that is taken back, unless the job finished
   * them itself.
   */
  savedSegmentIds?: readonly string[];
};

/**
 * The `sourceText\0contextKey` pairs of the given exact matches that the memory holds an approved
 * unit for in that context.
 */
async function inContextMemoryUnits(input: {
  memoryIds: string[];
  sourceLocale: string;
  targetLocale: string;
  candidates: { sourceText: string; contextKey: string }[];
}): Promise<Set<string>> {
  const found = new Set<string>();
  if (input.memoryIds.length === 0 || input.candidates.length === 0) return found;
  for (let offset = 0; offset < input.candidates.length; offset += REPORTING_BATCH_SIZE) {
    const batch = input.candidates.slice(offset, offset + REPORTING_BATCH_SIZE);
    const rows = await db
      .select({
        sourceText: schema.memoryEntries.sourceText,
        contextKey: schema.memoryEntries.contextKey,
      })
      .from(schema.memoryEntries)
      .where(
        and(
          inArray(schema.memoryEntries.memoryId, input.memoryIds),
          eq(schema.memoryEntries.sourceLocale, input.sourceLocale),
          eq(schema.memoryEntries.targetLocale, input.targetLocale),
          eq(schema.memoryEntries.reviewStatus, "approved"),
          // The normalized source leads the lookup index; the raw source decides the match.
          inArray(schema.memoryEntries.normalizedSourceText, [
            ...new Set(
              batch.map((candidate) => normalizeTranslationMemorySourceText(candidate.sourceText)),
            ),
          ]),
          inArray(schema.memoryEntries.sourceText, [
            ...new Set(batch.map((candidate) => candidate.sourceText)),
          ]),
          inArray(schema.memoryEntries.contextKey, [
            ...new Set(batch.map((candidate) => candidate.contextKey)),
          ]),
        ),
      );
    for (const row of rows) found.add(`${row.sourceText}\0${row.contextKey}`);
  }
  return found;
}

/** A string's memory score, 0 to 101; null when it is not known. */
export type SegmentScorer = (segmentId: string, sourceText: string) => number | null;

/**
 * Scores strings against the project's memories, as Reports bands them. Throws when the memory
 * cannot be read or scored.
 */
export async function scoreSegments(
  input: AttachedProjectMemories &
    Pick<
      AnalysisInput,
      | "organizationId"
      | "projectId"
      | "jobId"
      | "sourceLocale"
      | "targetLocale"
      | "sourceEntries"
      | "segmentContexts"
    >,
  options: { cache?: MemoryScoreCache; signal?: AbortSignal } = {},
): Promise<SegmentScorer> {
  const { memoryIds, penalties, sourceLocale, targetLocale, organizationId, projectId, jobId } =
    input;
  const scores = await scoreAgainstMemory(
    {
      memoryIds,
      penalties,
      sourceLocale,
      targetLocale,
      organizationId,
      projectId,
      jobId,
      sourceTexts: [...new Set(Object.values(input.sourceEntries))],
    },
    options,
  );
  // Exact matches translated in the string's own context are in context (101). A memory with a
  // match penalty never gives one.
  const exactMemoryIds = memoryIds.filter((id) => !penalties[id]);
  const contextKeyOf = new Map<string, string>();
  if (input.segmentContexts) {
    for (const [segmentId, sourceText] of Object.entries(input.sourceEntries)) {
      const contextKey = memoryEntryContextKey(input.segmentContexts[segmentId]);
      if (contextKey && scores.get(sourceText) === EXACT_MEMORY_MATCH_SCORE) {
        contextKeyOf.set(segmentId, contextKey);
      }
    }
  }
  let inContext = new Set<string>();
  if (contextKeyOf.size > 0) {
    try {
      inContext = await inContextMemoryUnits({
        memoryIds: exactMemoryIds,
        sourceLocale,
        targetLocale,
        candidates: [...contextKeyOf].map(([segmentId, contextKey]) => ({
          sourceText: input.sourceEntries[segmentId]!,
          contextKey,
        })),
      });
    } catch (error) {
      // The strings keep their exact (100) score.
      console.warn("reporting_in_context_match_unavailable", {
        jobId,
        ...safeErrorLogFields(error),
      });
    }
  }
  return (segmentId, sourceText) => {
    const contextKey = contextKeyOf.get(segmentId);
    return contextKey && inContext.has(`${sourceText}\0${contextKey}`)
      ? IN_CONTEXT_MEMORY_MATCH_SCORE
      : (scores.get(sourceText) ?? null);
  };
}

/** Options for a caller that must know when a write fails: `strict` throws instead of logging. */
type StrictWriteOptions = { strict?: boolean };

export async function captureAnalysis(input: AnalysisInput, options: MemoryOptions = {}) {
  try {
    await writeReportingAnalysis(input, options);
  } catch (error) {
    console.warn("reporting_analysis_failed", { jobId: input.jobId, ...safeErrorLogFields(error) });
  }
}

export { isMemoryUnavailableError, MEMORY_UNAVAILABLE } from "./memory-unavailable";

type MemoryOptions = {
  memoryCache?: MemoryScoreCache;
  /**
   * Record the strings without reading the memory, so they have no match band: for a caller that
   * could not read the memory and wants the strings recorded all the same.
   */
  withoutMemory?: boolean;
};

/**
 * Writes an analysis like `captureAnalysis`, but throws on failure.
 */
export async function recordAnalysis(
  input: AnalysisInput,
  options: MemoryOptions = {},
): Promise<void> {
  await writeReportingAnalysis(input, { ...options, strict: true });
}

/** Those of a workspace's jobs that no other TMS runs, with their projects. */
function nativeJobs(organizationId: string, jobIds: string[]) {
  return db
    .select({ id: schema.jobs.id, projectId: schema.jobs.projectId })
    .from(schema.jobs)
    .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
    .where(
      and(
        inArray(schema.jobs.id, jobIds),
        eq(schema.jobs.organizationId, organizationId),
        isNull(schema.externalJobDetails.jobId),
      ),
    );
}

/** Writes the analyses and marks their strings for the daily summary. */
async function writeReportingAnalysis(
  input: AnalysisInput,
  options: StrictWriteOptions & MemoryOptions = {},
): Promise<void> {
  await reportingStart(input.organizationId);
  if (input.jobId) {
    const [job] = await nativeJobs(input.organizationId, [input.jobId]);
    if (job?.projectId !== input.projectId) return;
  }
  const step = input.step ?? "translation";
  let memories: AttachedProjectMemories | null = null;
  if (!options.withoutMemory) {
    try {
      memories = await listAttachedProjectMemories(input.projectId);
    } catch (error) {
      if (options.strict) throw memoryUnavailable(error);
      console.warn("reporting_match_analysis_unavailable", { jobId: input.jobId });
    }
  }
  let scoreOf: SegmentScorer = () => null;
  if (memories) {
    try {
      scoreOf = await scoreSegments({ ...input, ...memories }, { cache: options.memoryCache });
    } catch (error) {
      if (options.strict) throw memoryUnavailable(error);
      console.warn("reporting_match_analysis_unavailable", { jobId: input.jobId });
    }
  }
  await db.transaction(async (tx) => {
    await writeAnalysisGroups(tx, input.organizationId, [
      { ...input, step, scoreOf: memories ? scoreOf : null },
    ]);
    await releaseSavedStrings(tx, { ...input, step });
  });
}

/**
 * Takes the strings the project already had translated out of a job's work, where an earlier
 * attempt recorded them and did not finish them, and marks them for the daily summary.
 */
async function releaseSavedStrings(
  tx: DatabaseClient,
  input: AnalysisInput & { step: ReportStep },
) {
  if (!input.jobId || !input.savedSegmentIds?.length) return;
  const analyses = schema.reportingAnalyses;
  for (const batch of batches([...input.savedSegmentIds])) {
    const released = await tx
      .update(analyses)
      .set({ isCurrent: false })
      .where(
        and(
          eq(analyses.organizationId, input.organizationId),
          eq(analyses.jobId, input.jobId),
          eq(analyses.targetLocale, input.targetLocale),
          eq(analyses.step, input.step),
          eq(analyses.isCurrent, true),
          inArray(analyses.segmentId, batch),
          sql`not exists (
            select 1 from ${schema.reportingActivity} c
            where c.organization_id = ${analyses.organizationId}
              and c.operation_key = 'completion:' || ${analyses.id} || ':' || ${analyses.step}
          )`,
        ),
      )
      .returning({ projectId: analyses.projectId, segmentId: analyses.segmentId });
    await markStringsByProject(tx, input.organizationId, released);
  }
}

/** Strings of one task (or, outside a task, one project), language and step, recorded together. */
type AnalysisGroup = Omit<
  AnalysisInput,
  "organizationId" | "segmentContexts" | "savedSegmentIds"
> & {
  step: ReportStep;
  /** A string's memory score; null when the memory could not be read. */
  scoreOf: ((segmentId: string, sourceText: string) => number | null) | null;
};

const revisionOf = (sourceText: string) => createHash("sha256").update(sourceText).digest("hex");

/** Rows in lots of the size one statement writes. */
function* batches<T>(rows: T[]): Generator<T[]> {
  for (let offset = 0; offset < rows.length; offset += REPORTING_BATCH_SIZE)
    yield rows.slice(offset, offset + REPORTING_BATCH_SIZE);
}

/**
 * Writes the analyses of any number of groups in a few statements and marks their strings for the
 * daily summary, with the rows that writing the groups one after another would leave.
 */
async function writeAnalysisGroups(
  tx: DatabaseClient,
  organizationId: string,
  groups: AnalysisGroup[],
) {
  const scopes = new Map(
    groups.map((group) => [analysisScopeLockKey({ organizationId, ...group }), group]),
  );
  // One writer at a time per job (or, outside a job, project), language and step. Without it,
  // two captures of different source texts for one string can each mark the old row stale
  // before either new row exists, and both new rows stay current. Matching runs before this,
  // so the lock is held only for the reads and writes below. Taken in a stable order, so two
  // writers of the same scopes cannot wait for each other.
  await tx.execute(sql`
    select pg_advisory_xact_lock(hashtextextended(key, 0))
    from (select key from unnest(${sql.param([...scopes.keys()].sort())}::text[]) as k(key) order by key) keys
  `);
  const recorded = await recordedRevisions(tx, organizationId, groups);
  // The other way round: under which of those keys each string is recorded.
  const keysOf = new Map<string, Set<string>>();
  const record = (scope: string, segmentId: string, key: string) => {
    const identity = `${scope}\u0000${segmentId}`;
    recorded.set(key, (recorded.get(key) ?? new Set()).add(segmentId));
    keysOf.set(identity, (keysOf.get(identity) ?? new Set()).add(key));
  };
  for (const [key, holders] of recorded) {
    const scope = key.slice(0, key.lastIndexOf("\u0000"));
    for (const segmentId of holders) record(scope, segmentId, key);
  }
  const rows = new Map<string, typeof schema.reportingAnalyses.$inferInsert>();
  for (const group of groups) {
    const { projectId, jobId, step, sourceLocale, targetLocale } = group;
    const scope = analysisScopeLockKey({ organizationId, ...group });
    // A copy is a repetition by the same key within this group as across groups and runs: the
    // hash of the raw text, which is also the row's identity. A string that differs only in
    // spacing is not one.
    const repeated = new Map<string, boolean>();
    for (const [segmentId, sourceText] of Object.entries(group.sourceEntries)) {
      const sourceRevision = revisionOf(sourceText);
      // The first copy in the group is new unless another string held the text before.
      const repetition =
        repeated.get(sourceRevision) ??
        [...(recorded.get(`${scope}\u0000${sourceRevision}`) ?? [])].some(
          (holder) => !Object.hasOwn(group.sourceEntries, holder),
        );
      repeated.set(sourceRevision, true);
      const identity = `${scope}\u0000${segmentId}`;
      const written = rows.get(identity);
      if (written) {
        // Two groups hold the string: the second finds the first's row, as a re-save does.
        written.billable = written.billable || (group.billable ?? false);
        continue;
      }
      const score = group.scoreOf ? group.scoreOf(segmentId, sourceText) : null;
      const characters = countSourceCharacters(sourceText, sourceLocale);
      rows.set(identity, {
        organizationId,
        projectId,
        jobId: jobId ?? null,
        step,
        segmentId,
        sourceRevision,
        sourceLocale,
        targetLocale,
        words: countSourceWords(sourceText, sourceLocale),
        characters: characters.withoutSpaces,
        charactersWithSpaces: characters.withSpaces,
        billable: group.billable ?? false,
        matchScore: score,
        bucket: matchBucket(score, repetition),
        algorithmVersion: MATCH_ALGORITHM_VERSION,
        createdAt: group.occurredAt?.[segmentId],
      });
    }
    // What the next group of the scope finds recorded: each string under its new text only.
    for (const [segmentId, sourceText] of Object.entries(group.sourceEntries)) {
      const identity = `${scope}\u0000${segmentId}`;
      for (const key of keysOf.get(identity) ?? []) recorded.get(key)?.delete(segmentId);
      keysOf.delete(identity);
      record(scope, segmentId, `${scope}\u0000${revisionOf(sourceText)}`);
    }
  }
  for (const batch of batches([...rows.values()])) {
    // Only a current analysis of a different text stops being current: a re-save of the same
    // text keeps its row as it is.
    await tx.execute(sql`
      update reporting_analyses a set is_current = false
      from unnest(
        ${sql.param(batch.map((row) => row.jobId))}::text[],
        ${sql.param(batch.map((row) => row.segmentId))}::text[],
        ${sql.param(batch.map((row) => row.sourceRevision))}::text[],
        ${sql.param(batch.map((row) => row.targetLocale))}::text[],
        ${sql.param(batch.map((row) => row.step))}::text[]
      ) as w(job_id, segment_id, source_revision, target_locale, step)
      where a.organization_id = ${organizationId} and a.segment_id = w.segment_id
        and a.target_locale = w.target_locale and a.step = w.step
        and a.job_id is not distinct from w.job_id
        and a.is_current and a.source_revision <> w.source_revision
    `);
    await tx
      .insert(schema.reportingAnalyses)
      .values(batch)
      .onConflictDoUpdate({
        target: [
          schema.reportingAnalyses.organizationId,
          schema.reportingAnalyses.jobId,
          schema.reportingAnalyses.segmentId,
          schema.reportingAnalyses.sourceRevision,
          schema.reportingAnalyses.targetLocale,
          schema.reportingAnalyses.step,
        ],
        set: {
          isCurrent: true,
          billable: sql`${schema.reportingAnalyses.billable} or excluded.billable`,
        },
      });
  }
  await markStringsByProject(tx, organizationId, rows.values());
}

/** Marks strings for the daily summary, project by project. */
async function markStringsByProject(
  tx: DatabaseClient,
  organizationId: string,
  strings: Iterable<{ projectId?: string | null; segmentId: string }>,
) {
  const byProject = new Map<string, string[]>();
  for (const { projectId, segmentId } of strings) {
    if (!projectId) continue;
    const segments = byProject.get(projectId);
    if (segments) segments.push(segmentId);
    else byProject.set(projectId, [segmentId]);
  }
  for (const [projectId, segments] of byProject)
    await markSummaryStrings(tx, organizationId, projectId, segments);
}

/** Names the scope that `writeAnalysisGroups` serializes its writes on. */
export function analysisScopeLockKey(input: {
  organizationId: string;
  projectId: string;
  jobId?: string;
  targetLocale: string;
  step: "translation" | "review";
}): string {
  const scope = input.jobId ? `job:${input.jobId}` : `project:${input.projectId}`;
  return ["reporting-analysis", input.organizationId, scope, input.targetLocale, input.step].join(
    ":",
  );
}

/**
 * The strings that hold each of the groups' source revisions in a current analysis of the same job
 * (or, outside a job, the same project), language and step, by scope and revision. A copy recorded
 * earlier makes a string a repetition, even when the two were saved and recorded in different runs.
 */
async function recordedRevisions(
  tx: DatabaseClient,
  organizationId: string,
  groups: AnalysisGroup[],
): Promise<Map<string, Set<string>>> {
  const holders = new Map<string, Set<string>>();
  const analyses = schema.reportingAnalyses;
  const read = async (of: AnalysisGroup[], inScope: SQL | undefined) => {
    const revisions = new Set(
      of.flatMap((group) => Object.values(group.sourceEntries).map(revisionOf)),
    );
    for (const batch of batches([...revisions])) {
      // Rows of another group's scope can come along; they are kept under their own scope.
      const rows = await tx
        .select({
          projectId: analyses.projectId,
          jobId: analyses.jobId,
          targetLocale: analyses.targetLocale,
          step: analyses.step,
          segmentId: analyses.segmentId,
          sourceRevision: analyses.sourceRevision,
        })
        .from(analyses)
        .where(
          and(
            eq(analyses.organizationId, organizationId),
            inScope,
            inArray(analyses.targetLocale, [...new Set(of.map((group) => group.targetLocale))]),
            inArray(analyses.step, [...new Set(of.map((group) => group.step))]),
            eq(analyses.isCurrent, true),
            inArray(analyses.sourceRevision, batch),
          ),
        );
      for (const row of rows) {
        const scope = analysisScopeLockKey({
          organizationId,
          projectId: row.projectId ?? "",
          jobId: row.jobId ?? undefined,
          targetLocale: row.targetLocale,
          step: row.step,
        });
        const key = `${scope}\u0000${row.sourceRevision}`;
        const segments = holders.get(key);
        if (segments) segments.add(row.segmentId);
        else holders.set(key, new Set([row.segmentId]));
      }
    }
  };
  const inJobs = groups.filter((group) => group.jobId);
  if (inJobs.length > 0)
    await read(inJobs, inArray(analyses.jobId, [...new Set(inJobs.map((group) => group.jobId!))]));
  const outside = groups.filter((group) => !group.jobId);
  if (outside.length > 0)
    await read(
      outside,
      and(
        isNull(analyses.jobId),
        inArray(analyses.projectId, [...new Set(outside.map((group) => group.projectId))]),
      ),
    );
  return holders;
}

type CompletionsInput = {
  organizationId: string;
  jobId?: string;
  targetLocale: string;
  sourceEntries: Record<string, string>;
  provenance: "human" | "automated";
  step?: "translation" | "review";
  /** The person whose work this is; recorded on human completions. */
  actorUserId?: string | null;
  /** When each string was finished, by segment id; recorded instead of the write time. */
  occurredAt?: Record<string, Date>;
  /** Where each finished string's text came from, by segment id; `source` for the rest. */
  sources?: Record<string, CompletionSource>;
  source?: CompletionSource;
  /** Whether a person finished the string without changing its text, by segment id. */
  unchanged?: Record<string, boolean>;
  /** How close a person's text is to the text they were given (`postEditScore`), by segment id. */
  postEditScores?: Record<string, number>;
};

export async function captureCompletions(input: CompletionsInput, database: DatabaseClient = db) {
  try {
    await writeReportingCompletions(input, database);
  } catch (error) {
    console.warn("reporting_completions_failed", {
      jobId: input.jobId,
      ...safeErrorLogFields(error),
    });
  }
}

/** Writes completions like `captureCompletions`, but throws on failure. */
export async function recordCompletions(input: CompletionsInput) {
  await writeReportingCompletions(input, db);
}

/** Writes the completions (and people's costs) and marks their strings for the daily summary. */
async function writeReportingCompletions(
  input: CompletionsInput,
  database: DatabaseClient,
): Promise<void> {
  const step = input.step ?? "translation";
  const segmentIds = Object.keys(input.sourceEntries);
  if (segmentIds.length === 0) return;
  const analyses = await database
    .select()
    .from(schema.reportingAnalyses)
    .where(
      and(
        eq(schema.reportingAnalyses.organizationId, input.organizationId),
        input.jobId
          ? eq(schema.reportingAnalyses.jobId, input.jobId)
          : isNull(schema.reportingAnalyses.jobId),
        eq(schema.reportingAnalyses.targetLocale, input.targetLocale),
        eq(schema.reportingAnalyses.step, step),
        eq(schema.reportingAnalyses.isCurrent, true),
        inArray(schema.reportingAnalyses.segmentId, segmentIds),
      ),
    );
  const completions = analyses
    .filter((analysis) => {
      const source = input.sourceEntries[analysis.segmentId];
      return source !== undefined && revisionOf(source) === analysis.sourceRevision;
    })
    .map((analysis) => completionOf(input, analysis));
  await database.transaction((tx) => writeCompletions(tx, input.organizationId, completions));
}

type Analysis = Pick<
  typeof schema.reportingAnalyses.$inferSelect,
  | "id"
  | "projectId"
  | "jobId"
  | "segmentId"
  | "sourceLocale"
  | "targetLocale"
  | "step"
  | "words"
  | "characters"
  | "charactersWithSpaces"
  | "bucket"
>;

/** One finished string: the analysis it finishes, by whom and how. */
type Completion = {
  analysis: Analysis;
  human: boolean;
  actorUserId: string | null;
  source: CompletionSource | null;
  unchanged: boolean | null;
  postEditScore: number | null;
  createdAt: Date | undefined;
};

function completionOf(
  input: Pick<
    CompletionsInput,
    | "provenance"
    | "actorUserId"
    | "sources"
    | "source"
    | "unchanged"
    | "postEditScores"
    | "occurredAt"
  >,
  analysis: Analysis,
): Completion {
  const { segmentId } = analysis;
  const human = input.provenance === "human";
  return {
    analysis,
    human,
    actorUserId: human ? (input.actorUserId ?? null) : null,
    source: input.sources?.[segmentId] ?? input.source ?? null,
    unchanged: input.unchanged?.[segmentId] ?? null,
    postEditScore: human ? (input.postEditScores?.[segmentId] ?? null) : null,
    createdAt: input.occurredAt?.[segmentId],
  };
}

const postEditBucketOf = ({ postEditScore }: Completion) =>
  postEditScore === null ? null : matchBucket(postEditScore);

/**
 * Writes finished strings and what people's work on them costs, and marks the strings for the
 * daily summary. Two completions of one analysis are written in the order given.
 */
async function writeCompletions(
  tx: DatabaseClient,
  organizationId: string,
  completions: Completion[],
) {
  // One statement cannot write a row twice, so an analysis's second completion goes into a second
  // round, after the first is written.
  const rounds: Completion[][] = [];
  const times = new Map<string, number>();
  for (const completion of completions) {
    const round = times.get(completion.analysis.id) ?? 0;
    times.set(completion.analysis.id, round + 1);
    (rounds[round] ??= []).push(completion);
  }
  const finished: Completion[] = [];
  const paid: Completion[][] = [];
  for (const round of rounds) {
    const byAnalysis = new Map(round.map((completion) => [completion.analysis.id, completion]));
    const written = (rows: { analysisId: string | null }[]) =>
      rows.flatMap(({ analysisId }) => byAnalysis.get(analysisId ?? "") ?? []);
    const valuesOf = (completion: Completion) => ({
      organizationId,
      projectId: completion.analysis.projectId,
      jobId: completion.analysis.jobId,
      operationKey: `completion:${completion.analysis.id}:${completion.analysis.step}`,
      kind: "completion" as const,
      step: completion.analysis.step,
      targetLocale: completion.analysis.targetLocale,
      analysisId: completion.analysis.id,
      actorUserId: completion.actorUserId,
      source: completion.source,
      unchanged: completion.unchanged,
      postEditScore: completion.postEditScore,
      postEditBucket: postEditBucketOf(completion),
      createdAt: completion.createdAt,
    });
    for (const batch of batches(round.filter((completion) => !completion.human))) {
      const rows = await tx
        .insert(schema.reportingActivity)
        .values(batch.map(valuesOf))
        .onConflictDoNothing()
        .returning({ analysisId: schema.reportingActivity.analysisId });
      finished.push(...written(rows));
    }
    const byPeople: Completion[] = [];
    for (const batch of batches(round.filter((completion) => completion.human))) {
      const rows = await tx
        .insert(schema.reportingActivity)
        .values(batch.map(valuesOf))
        // One completion per analysis and step: when a person finishes a string a job already
        // completed (a post-edit), the person is added to that completion rather than dropped,
        // and it is dated by the person's save: the work is theirs, done then, not on the job's
        // day. The source becomes what the person's save says: the job's when they kept its
        // text, their own when they rewrote it; the job's stays only when the save does not know.
        .onConflictDoUpdate({
          target: [schema.reportingActivity.organizationId, schema.reportingActivity.operationKey],
          set: {
            actorUserId: sql`excluded.actor_user_id`,
            source: sql`coalesce(excluded.source, ${schema.reportingActivity.source})`,
            unchanged: sql`excluded.unchanged`,
            postEditScore: sql`excluded.post_edit_score`,
            postEditBucket: sql`excluded.post_edit_bucket`,
            createdAt: sql`excluded.created_at`,
          },
          // A job's completion gets the person who then saved. The same person's later save
          // replaces the score, band and day; another person's save does not steal the row.
          where: sql`(
            ${schema.reportingActivity.actorUserId} is null and excluded.actor_user_id is not null
            or ${schema.reportingActivity.actorUserId} is not distinct from excluded.actor_user_id
              and excluded.created_at >= ${schema.reportingActivity.createdAt}
          )`,
        })
        .returning({ analysisId: schema.reportingActivity.analysisId });
      byPeople.push(...written(rows));
    }
    finished.push(...byPeople);
    paid.push(byPeople);
  }
  const rates = await completionRates(tx, organizationId, paid.flat());
  for (const round of paid) await writePeoplesCosts(tx, organizationId, round, rates);
  await markStringsByProject(
    tx,
    organizationId,
    finished.map(({ analysis }) => analysis),
  );
}

type CompletionRates = {
  /** The task has a fixed fee for the step, charged when it succeeds instead of by the string. */
  hasFixedFee: (analysis: Analysis) => boolean;
  rateFor: (analysis: Analysis) => ReturnType<typeof rateLine>;
};

/**
 * What prices the completions, read once for all of them. A person's work is priced when it is
 * finished, at the rate in force then, as the estimate prices it (`resolveReportingRate`): the
 * task's own card as it was when the task was priced, else its project budget's card now.
 */
async function completionRates(
  tx: DatabaseClient,
  organizationId: string,
  completions: Completion[],
): Promise<CompletionRates> {
  const idsOf = (key: "jobId" | "projectId") => [
    ...new Set(completions.flatMap(({ analysis }) => analysis[key] ?? [])),
  ];
  const [jobIds, projectIds] = [idsOf("jobId"), idsOf("projectId")];
  const taskRates =
    jobIds.length === 0
      ? []
      : await tx
          .select()
          .from(schema.reportingTaskRates)
          .where(
            and(
              eq(schema.reportingTaskRates.organizationId, organizationId),
              inArray(schema.reportingTaskRates.jobId, jobIds),
            ),
          );
  const budgets =
    projectIds.length === 0
      ? []
      : await tx
          .select()
          .from(schema.reportingBudgets)
          .where(
            and(
              eq(schema.reportingBudgets.organizationId, organizationId),
              inArray(schema.reportingBudgets.projectId, projectIds),
            ),
          );
  const taskRateOf = new Map(taskRates.map((rate) => [`${rate.jobId}\u0000${rate.step}`, rate]));
  const budgetOf = new Map(budgets.map((budget) => [budget.projectId, budget]));
  const lines = new Map<string, ReturnType<typeof rateLine>>();
  return {
    hasFixedFee: (analysis) =>
      (taskRateOf.get(`${analysis.jobId}\u0000${analysis.step}`)?.overrideUsd ?? null) !== null,
    rateFor: async (analysis) => {
      if (!analysis.projectId) return null;
      const card = cardOf(
        taskRateOf.get(`${analysis.jobId}\u0000${analysis.step}`),
        budgetOf.get(analysis.projectId),
      );
      if (!card) return null;
      const { sourceLocale, targetLocale, step } = analysis;
      const key = [card.name, card.taskRateId ?? "", sourceLocale, targetLocale, step].join(
        "\u0000",
      );
      let line = lines.get(key);
      if (!line) {
        line = rateLine(
          tx,
          { organizationId, sourceLocale, targetLocale, step },
          card.name,
          card.asOf,
        );
        lines.set(key, line);
      }
      return line;
    },
  };
}

/** Prices people's finished strings: at most one completion of each analysis. */
async function writePeoplesCosts(
  tx: DatabaseClient,
  organizationId: string,
  completions: Completion[],
  { hasFixedFee, rateFor }: CompletionRates,
) {
  const costs: (typeof schema.reportingCosts.$inferInsert)[] = [];
  for (const completion of completions) {
    const { analysis } = completion;
    if (hasFixedFee(analysis)) continue;
    const rate = await rateFor(analysis);
    // An hourly line prices the time logged on the task, not its strings.
    if (rate?.basis === "hour") continue;
    // Priced in the rate's own unit, whatever unit a report later shows.
    const units =
      rate?.basis === "character"
        ? analysis.characters
        : rate?.basis === "character_with_spaces"
          ? analysis.charactersWithSpaces
          : analysis.words;
    const priced = rate && units !== null;
    costs.push({
      organizationId,
      projectId: analysis.projectId,
      jobId: analysis.jobId,
      operationKey: `human:${analysis.id}:${analysis.step}`,
      kind: "human",
      step: analysis.step,
      targetLocale: analysis.targetLocale,
      rateId: rate?.id ?? null,
      amountUsd: priced
        ? unitCost(
            rate.rate,
            units,
            paidPercent(
              rate.percentages,
              // A post-edit line pays by how much the person changed the text they were given;
              // without a score (nothing given, or too long to score), by the memory band.
              rate.pricing === "post_edit"
                ? (postEditBucketOf(completion) ?? analysis.bucket)
                : analysis.bucket,
            ),
          )
        : null,
      basis: priced ? "rate" : "unpriced",
      createdAt: completion.createdAt,
    });
  }
  // A cost whose completion has no time of its own keeps the day it was first recorded.
  for (const dated of [true, false]) {
    for (const batch of batches(costs.filter((cost) => (cost.createdAt !== undefined) === dated))) {
      await tx
        .insert(schema.reportingCosts)
        .values(batch)
        .onConflictDoUpdate({
          target: [schema.reportingCosts.organizationId, schema.reportingCosts.operationKey],
          set: {
            rateId: sql`excluded.rate_id`,
            amountUsd: sql`excluded.amount_usd`,
            basis: sql`excluded.basis`,
            ...(dated ? { createdAt: sql`excluded.created_at` } : {}),
          },
        });
    }
  }
}

/** Saves of one task or project, language, step and person, with what finishing them records. */
export type SavedWork = Omit<AnalysisGroup, "scoreOf"> &
  Pick<
    CompletionsInput,
    "provenance" | "actorUserId" | "sources" | "unchanged" | "postEditScores"
  > & {
    /** The memory score of each source text. */
    scores: ReadonlyMap<string, number>;
  };

/**
 * Records content editor saves, each both arrived and finished, in one transaction whose number of
 * statements does not grow with the number of groups. The groups are recorded in the order given.
 */
export async function recordSavedWork(organizationId: string, groups: SavedWork[]): Promise<void> {
  if (groups.length === 0) return;
  await reportingStart(organizationId);
  const jobIds = [...new Set(groups.flatMap((group) => group.jobId ?? []))];
  const jobs = jobIds.length === 0 ? [] : await nativeJobs(organizationId, jobIds);
  const projectOfJob = new Map(jobs.map((job) => [job.id, job.projectId]));
  // A job another TMS runs is not analysed here. A string it holds that was analysed before
  // can still be finished.
  const analysed = groups.filter(
    (group) => !group.jobId || projectOfJob.get(group.jobId) === group.projectId,
  );
  const strings = groups.flatMap((group) =>
    Object.entries(group.sourceEntries).map(([segmentId, sourceText]) => ({
      group,
      segmentId,
      sourceRevision: revisionOf(sourceText),
    })),
  );
  await db.transaction(async (tx) => {
    if (analysed.length > 0)
      await writeAnalysisGroups(
        tx,
        organizationId,
        analysed.map((group) => ({
          ...group,
          scoreOf: (_, sourceText) => group.scores.get(sourceText) ?? null,
        })),
      );
    const completions: Completion[] = [];
    for (const batch of batches(strings)) {
      const analyses = await tx.execute<Analysis & { position: number }>(sql`
        select w.position::integer as position, a.id, a.project_id as "projectId", a.job_id as "jobId",
          a.segment_id as "segmentId", a.source_locale as "sourceLocale",
          a.target_locale as "targetLocale", a.step, a.words, a.characters,
          a.characters_with_spaces as "charactersWithSpaces", a.bucket
        from unnest(
          ${sql.param(batch.map(({ group }) => group.jobId ?? null))}::text[],
          ${sql.param(batch.map(({ segmentId }) => segmentId))}::text[],
          ${sql.param(batch.map(({ sourceRevision }) => sourceRevision))}::text[],
          ${sql.param(batch.map(({ group }) => group.targetLocale))}::text[],
          ${sql.param(batch.map(({ group }) => group.step))}::text[]
        ) with ordinality as w(job_id, segment_id, source_revision, target_locale, step, position)
        join reporting_analyses a on a.organization_id = ${organizationId}
          and a.segment_id = w.segment_id and a.target_locale = w.target_locale and a.step = w.step
          and a.source_revision = w.source_revision and a.job_id is not distinct from w.job_id
          and a.is_current
        order by w.position
      `);
      for (const { position, ...analysis } of analyses.rows)
        completions.push(completionOf(batch[position - 1].group, analysis));
    }
    await writeCompletions(tx, organizationId, completions);
  });
}

/**
 * What Reports does when a task changes status: starts Reports for the workspace, charges a fixed
 * fee when the task succeeds, and recounts its strings when it is no longer open.
 */
export async function captureJobStatus(input: { jobId: string; status: string }) {
  try {
    await applyJobStatus(input);
  } catch (error) {
    console.warn("reporting_job_status_failed", {
      jobId: input.jobId,
      ...safeErrorLogFields(error),
    });
  }
}

async function applyJobStatus(input: { jobId: string; status: string }) {
  const [ownedJob] = await db
    .select({ organizationId: schema.jobs.organizationId })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, input.jobId))
    .limit(1);
  if (!ownedJob) {
    return;
  }

  await reportingStart(ownedJob.organizationId);
  if (input.status === "succeeded") await captureTaskOverrides(input.jobId);
  // A task that is no longer open holds its unfinished strings no more: they are counted
  // again, so Progress leaves them out. Status changes are not Reports writes, so nothing else
  // would mark them.
  if (!OPEN_TASK_STATUSES.has(input.status))
    await markTaskStrings(ownedJob.organizationId, input.jobId);
}

/** Marks a task's current strings for the daily summary, which counts them by whether it is open. */
async function markTaskStrings(organizationId: string, jobId: string) {
  // By the identity index's first two columns.
  await db.execute(sql`
    insert into reporting_summary_strings (organization_id, project_id, segment_id)
    select distinct organization_id, project_id, segment_id from reporting_analyses
    where organization_id = ${organizationId} and job_id = ${jobId} and is_current
      and project_id is not null
  `);
}

/** Fixed task fees are recognized once, at job success, never at quote creation. */
export async function captureTaskOverrides(jobId: string, database: DatabaseClient = db) {
  await database.execute(sql`
    insert into reporting_costs (organization_id, project_id, job_id, operation_key, kind, step, amount_usd, basis, created_at)
    select r.organization_id, j.project_id, j.id, 'task-override:' || r.id, 'human', r.step, r.override_usd, 'manual', coalesce(j.completed_at, now())
    from reporting_task_rates r join jobs j on j.id=r.job_id
    where j.id=${jobId} and j.status='succeeded' and r.override_usd is not null
    on conflict (organization_id, operation_key) do nothing
  `);
}
