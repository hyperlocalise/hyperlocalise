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
import { and, asc, eq, gt, inArray, or, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { FileTranslationSegmentStatus } from "@/lib/database/schema/file-translation-pipeline";

import {
  FILE_TRANSLATION_PIPELINE_BATCH_SIZE,
  fileTranslationPipelineProgressStep,
  planFileTranslationChunks,
} from "./file-translation-pipeline-plan";

/**
 * Postgres state for the queued file translation pipeline. Workflow steps pass job IDs and
 * counts; the strings, answers and chunk prompts stay here.
 */

const INSERT_BATCH_SIZE = 1_000;

const runs = schema.fileTranslationRuns;
const strings = schema.fileTranslationStrings;
const segments = schema.fileTranslationSegments;
const chunks = schema.fileTranslationChunks;

export type PipelineSegmentInput = {
  key: string;
  status: FileTranslationSegmentStatus;
  origin?: "memory" | "project" | "copy" | "model" | "source" | null;
  text?: string | null;
  tmScore?: number | null;
  approved?: boolean;
  locked?: boolean;
  projectApproved?: boolean;
  glossaryRetried?: boolean;
};

async function insertInBatches<T>(rows: readonly T[], insert: (batch: T[]) => Promise<unknown>) {
  for (let offset = 0; offset < rows.length; offset += INSERT_BATCH_SIZE) {
    await insert(rows.slice(offset, offset + INSERT_BATCH_SIZE));
  }
}

/**
 * Starts a job's pipeline from its parsed strings. A retried step or a new run of the same job
 * starts over: the strings are the file's, and nothing was sent for the old rows that still
 * counts, as the Lambda checks the run's workflow run ID.
 */
export async function createPipelineRun(input: {
  jobId: string;
  organizationId: string;
  workflowRunId: string;
  model: string;
  sourceLocale: string;
  sourceExtension: string;
  targetLocales: readonly string[];
  entries: Record<string, string>;
}): Promise<{ stringCount: number }> {
  const keys = Object.keys(input.entries).filter((key) => input.entries[key]?.trim());
  await db.transaction(async (tx) => {
    await tx.delete(chunks).where(eq(chunks.jobId, input.jobId));
    await tx.delete(segments).where(eq(segments.jobId, input.jobId));
    await tx.delete(strings).where(eq(strings.jobId, input.jobId));
    await tx.delete(runs).where(eq(runs.jobId, input.jobId));
    await tx.insert(runs).values({
      jobId: input.jobId,
      organizationId: input.organizationId,
      workflowRunId: input.workflowRunId,
      status: "translating",
      model: input.model,
      sourceLocale: input.sourceLocale,
      sourceExtension: input.sourceExtension,
      window: 0,
      stringCount: keys.length,
      localeCount: input.targetLocales.length,
      progressStep: fileTranslationPipelineProgressStep(keys.length, input.targetLocales.length),
    });
    await insertInBatches(
      keys.map((key, ordinal) => ({
        jobId: input.jobId,
        key,
        ordinal,
        sourceText: input.entries[key]!,
      })),
      (batch) => tx.insert(strings).values(batch),
    );
  });
  return { stringCount: keys.length };
}

/** The job's strings to translate, in file order. */
export async function loadPipelineSourceEntries(jobId: string): Promise<Record<string, string>> {
  const rows = await db
    .select({ key: strings.key, sourceText: strings.sourceText })
    .from(strings)
    .where(eq(strings.jobId, jobId))
    .orderBy(asc(strings.ordinal));
  return Object.fromEntries(rows.map((row) => [row.key, row.sourceText]));
}

/**
 * Writes one language's prepared segments, replacing any an earlier attempt wrote, and records
 * the reused count as the language's progress so far.
 */
export async function writePipelineLocaleSegments(input: {
  jobId: string;
  locale: string;
  rows: readonly PipelineSegmentInput[];
  reusedCount: number;
}) {
  await db.transaction(async (tx) => {
    await tx
      .delete(segments)
      .where(and(eq(segments.jobId, input.jobId), eq(segments.locale, input.locale)));
    await insertInBatches(
      input.rows.map((row) => ({
        jobId: input.jobId,
        locale: input.locale,
        key: row.key,
        status: row.status,
        origin: row.origin ?? null,
        text: row.text ?? null,
        tmScore: row.tmScore ?? null,
        approved: row.approved ?? false,
        locked: row.locked ?? false,
        projectApproved: row.projectApproved ?? false,
        glossaryRetried: row.glossaryRetried ?? false,
      })),
      (batch) => tx.insert(segments).values(batch),
    );
    await tx
      .update(runs)
      .set({
        progressReported: sql`${runs.progressReported} || jsonb_build_object(${input.locale}::text, ${input.reusedCount}::int)`,
        updatedAt: sql`now()`,
      })
      .where(eq(runs.jobId, input.jobId));
  });
}

/**
 * Splits every language's pending strings into chunks for a round and stores each chunk's
 * prompt. Languages take turns in the queue, so all of them move from the start.
 */
export async function planPipelineRound(input: {
  jobId: string;
  round: number;
  window: number;
  buildPrompt: (locale: string, sourceTexts: string[]) => string;
}): Promise<{ chunkCount: number; pendingCount: number }> {
  const pending = await db
    .select({ locale: segments.locale, key: segments.key, sourceText: strings.sourceText })
    .from(segments)
    .innerJoin(strings, and(eq(strings.jobId, segments.jobId), eq(strings.key, segments.key)))
    .where(and(eq(segments.jobId, input.jobId), eq(segments.status, "pending")))
    .orderBy(asc(segments.locale), asc(strings.ordinal));

  const byLocale = new Map<string, Array<{ key: string; sourceText: string }>>();
  for (const row of pending) {
    const list = byLocale.get(row.locale) ?? [];
    list.push({ key: row.key, sourceText: row.sourceText });
    byLocale.set(row.locale, list);
  }
  const locales = [...byLocale.keys()];

  let chunkCount = 0;
  await db.transaction(async (tx) => {
    await tx
      .delete(chunks)
      .where(and(eq(chunks.jobId, input.jobId), eq(chunks.round, input.round)));
    for (const [localeIndex, locale] of locales.entries()) {
      const planned = planFileTranslationChunks(byLocale.get(locale)!);
      for (const [chunkIndex, items] of planned.entries()) {
        const [chunk] = await tx
          .insert(chunks)
          .values({
            jobId: input.jobId,
            locale,
            round: input.round,
            status: "queued",
            ordinal: chunkIndex * locales.length + localeIndex,
            segmentCount: items.length,
            systemPrompt: input.buildPrompt(
              locale,
              items.map((item) => item.sourceText),
            ),
          })
          .returning({ id: chunks.id });
        await tx
          .update(segments)
          .set({ chunkId: chunk!.id, updatedAt: sql`now()` })
          .where(
            and(
              eq(segments.jobId, input.jobId),
              eq(segments.locale, locale),
              inArray(
                segments.key,
                items.map((item) => item.key),
              ),
            ),
          );
        chunkCount += 1;
      }
    }
    await tx
      .update(runs)
      .set({
        status: "translating",
        round: input.round,
        window: input.window,
        chunksTotal: chunkCount,
        chunksSettled: 0,
        chunksFailed: 0,
        lastProgressAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(eq(runs.jobId, input.jobId));
  });
  return { chunkCount, pendingCount: pending.length };
}

export type PipelineRoundStatus = {
  workflowRunId: string;
  jobStatus: string | null;
  chunksTotal: number;
  chunksSettled: number;
  chunksFailed: number;
  msSinceProgress: number;
};

export async function pipelineRoundStatus(jobId: string): Promise<PipelineRoundStatus | null> {
  const [row] = await db
    .select({
      workflowRunId: runs.workflowRunId,
      jobStatus: schema.jobs.status,
      chunksTotal: runs.chunksTotal,
      chunksSettled: runs.chunksSettled,
      chunksFailed: runs.chunksFailed,
      msSinceProgress: sql<number>`(extract(epoch from (now() - ${runs.lastProgressAt})) * 1000)::bigint`,
    })
    .from(runs)
    .leftJoin(schema.jobs, eq(schema.jobs.id, runs.jobId))
    .where(eq(runs.jobId, jobId))
    .limit(1);
  if (!row) return null;
  return { ...row, jobStatus: row.jobStatus ?? null, msSinceProgress: Number(row.msSinceProgress) };
}

/**
 * Picks the chunks to send now: queued chunks up to the window, and chunks sent so long ago that
 * their message was likely lost. Marks them sent in the same transaction.
 */
export async function claimPipelineWindow(input: {
  jobId: string;
  resendAfterMs: number;
}): Promise<{ chunkIds: string[]; resentCount: number }> {
  return db.transaction(async (tx) => {
    const [run] = await tx
      .select({ window: runs.window, status: runs.status })
      .from(runs)
      .where(eq(runs.jobId, input.jobId))
      .for("update");
    if (!run || run.status !== "translating") return { chunkIds: [], resentCount: 0 };

    const resent = await tx
      .update(chunks)
      .set({ sentAt: sql`now()` })
      .where(
        and(
          eq(chunks.jobId, input.jobId),
          eq(chunks.status, "sent"),
          sql`${chunks.sentAt} < now() - make_interval(secs => ${input.resendAfterMs / 1000})`,
        ),
      )
      .returning({ id: chunks.id });

    const [{ inFlight } = { inFlight: 0 }] = await tx
      .select({ inFlight: sql<number>`count(*)::int` })
      .from(chunks)
      .where(and(eq(chunks.jobId, input.jobId), eq(chunks.status, "sent")));
    const capacity = Math.max(0, run.window - inFlight);
    let claimed: Array<{ id: string }> = [];
    if (capacity > 0) {
      claimed = await tx
        .execute<{ id: string }>(sql`
        update file_translation_chunks set status = 'sent', sent_at = now()
        where id in (
          select id from file_translation_chunks
          where job_id = ${input.jobId} and status = 'queued'
          order by round, ordinal
          limit ${capacity}
          for update skip locked
        )
        returning id::text as id`)
        .then((result) => result.rows);
    }
    return {
      chunkIds: [...resent.map((row) => row.id), ...claimed.map((row) => row.id)],
      resentCount: resent.length,
    };
  });
}

/** Ends a round that stopped moving: what was never answered fails, so the job can finish. */
export async function failStalledPipelineRound(jobId: string): Promise<{ failedChunks: number }> {
  return db.transaction(async (tx) => {
    const failed = await tx
      .update(chunks)
      .set({ status: "failed", completedAt: sql`now()` })
      .where(and(eq(chunks.jobId, jobId), inArray(chunks.status, ["queued", "sent"])))
      .returning({ id: chunks.id });
    await tx
      .update(segments)
      .set({ status: "failed", updatedAt: sql`now()` })
      .where(and(eq(segments.jobId, jobId), eq(segments.status, "pending")));
    await tx
      .update(runs)
      .set({
        chunksSettled: sql`${runs.chunksTotal}`,
        chunksFailed: sql`${runs.chunksFailed} + ${failed.length}`,
        updatedAt: sql`now()`,
      })
      .where(eq(runs.jobId, jobId));
    return { failedChunks: failed.length };
  });
}

export async function setPipelineRunState(input: {
  jobId: string;
  status?: "translating" | "reviewing" | "finalizing" | "done" | "failed" | "cancelled";
  resumeUrl?: string | null;
}) {
  await db
    .update(runs)
    .set({
      ...(input.status ? { status: input.status } : {}),
      ...(input.resumeUrl !== undefined ? { resumeUrl: input.resumeUrl } : {}),
      updatedAt: sql`now()`,
    })
    .where(eq(runs.jobId, input.jobId));
}

export type PipelineCursor = { locale: string; key: string } | null;

export type PipelineAnswerRow = {
  locale: string;
  key: string;
  sourceText: string;
  text: string;
  glossaryRetried: boolean;
};

/**
 * Reads the next batch of model answers to check, in (language, key) order after the cursor.
 */
export async function loadPipelineAnswerBatch(input: {
  jobId: string;
  after: PipelineCursor;
}): Promise<PipelineAnswerRow[]> {
  const rows = await db
    .select({
      locale: segments.locale,
      key: segments.key,
      sourceText: strings.sourceText,
      text: segments.text,
      glossaryRetried: segments.glossaryRetried,
    })
    .from(segments)
    .innerJoin(strings, and(eq(strings.jobId, segments.jobId), eq(strings.key, segments.key)))
    .where(
      and(
        eq(segments.jobId, input.jobId),
        eq(segments.status, "translated"),
        input.after
          ? or(
              gt(segments.locale, input.after.locale),
              and(eq(segments.locale, input.after.locale), gt(segments.key, input.after.key)),
            )
          : undefined,
      ),
    )
    .orderBy(asc(segments.locale), asc(segments.key))
    .limit(FILE_TRANSLATION_PIPELINE_BATCH_SIZE);
  return rows.map((row) => ({ ...row, text: row.text ?? "" }));
}

/** Writes the checked outcomes of a batch of answers. */
export async function applyPipelineOutcomes(input: {
  jobId: string;
  outcomes: ReadonlyArray<{
    locale: string;
    key: string;
    status: FileTranslationSegmentStatus;
    glossaryRetried: boolean;
    /** Held strings keep their source text in the output. */
    text?: string;
  }>;
}) {
  if (input.outcomes.length === 0) return;
  const payload = JSON.stringify(
    input.outcomes.map((outcome) => ({
      locale: outcome.locale,
      key: outcome.key,
      status: outcome.status,
      glossary_retried: outcome.glossaryRetried,
      text: outcome.text ?? null,
    })),
  );
  await db.execute(sql`
    update file_translation_segments s
    set status = u.status,
        glossary_retried = u.glossary_retried,
        text = coalesce(u.text, s.text),
        origin = case when u.text is not null then 'source' else s.origin end,
        approved = case when u.status in ('accepted') then s.approved else false end,
        locked = case when u.status in ('accepted') then s.locked else false end,
        chunk_id = case when u.status = 'pending' then null else s.chunk_id end,
        updated_at = now()
    from jsonb_to_recordset(${payload}::jsonb)
      as u(locale text, key text, status text, glossary_retried boolean, text text)
    where s.job_id = ${input.jobId} and s.locale = u.locale and s.key = u.key`);
}

export type PipelinePersistRow = {
  key: string;
  ordinal: number;
  sourceText: string;
  text: string;
  status: FileTranslationSegmentStatus;
  origin: string | null;
  approved: boolean;
  locked: boolean;
};

/** The next batch of a language's finished strings to save to the project, in file order. */
export async function loadPipelinePersistBatch(input: {
  jobId: string;
  locale: string;
  afterOrdinal: number;
}): Promise<PipelinePersistRow[]> {
  const rows = await db
    .select({
      key: segments.key,
      ordinal: strings.ordinal,
      sourceText: strings.sourceText,
      text: segments.text,
      status: segments.status,
      origin: segments.origin,
      approved: segments.approved,
      locked: segments.locked,
    })
    .from(segments)
    .innerJoin(strings, and(eq(strings.jobId, segments.jobId), eq(strings.key, segments.key)))
    .where(
      and(
        eq(segments.jobId, input.jobId),
        eq(segments.locale, input.locale),
        inArray(segments.status, ["prefilled", "accepted", "review"]),
        gt(strings.ordinal, input.afterOrdinal),
      ),
    )
    .orderBy(asc(strings.ordinal))
    .limit(FILE_TRANSLATION_PIPELINE_BATCH_SIZE);
  return rows.map((row) => ({ ...row, text: row.text ?? "" }));
}

/**
 * Every string of a language as the output file should have it: answers and reused text, and the
 * source text for strings held for people or never answered.
 */
export async function loadPipelineRenderEntries(input: {
  jobId: string;
  locale: string;
}): Promise<Record<string, string>> {
  const rows = await db
    .select({
      key: segments.key,
      status: segments.status,
      text: segments.text,
      sourceText: strings.sourceText,
    })
    .from(segments)
    .innerJoin(strings, and(eq(strings.jobId, segments.jobId), eq(strings.key, segments.key)))
    .where(and(eq(segments.jobId, input.jobId), eq(segments.locale, input.locale)));
  return Object.fromEntries(
    rows.map((row) => [
      row.key,
      ["prefilled", "accepted", "review"].includes(row.status) && row.text != null
        ? row.text
        : row.sourceText,
    ]),
  );
}

export type PipelineLocaleSummary = {
  locale: string;
  total: number;
  failed: number;
  reused: number;
  translated: number;
  review: number;
  held: number;
};

export async function pipelineLocaleSummaries(jobId: string): Promise<PipelineLocaleSummary[]> {
  const rows = await db
    .select({
      locale: segments.locale,
      total: sql<number>`count(*)::int`,
      failed: sql<number>`(count(*) filter (where ${segments.status} in ('failed', 'invalid', 'pending')))::int`,
      reused: sql<number>`(count(*) filter (where ${segments.status} = 'prefilled'))::int`,
      translated: sql<number>`(count(*) filter (where ${segments.status} = 'accepted'))::int`,
      review: sql<number>`(count(*) filter (where ${segments.status} = 'review'))::int`,
      held: sql<number>`(count(*) filter (where ${segments.status} = 'held'))::int`,
    })
    .from(segments)
    .where(eq(segments.jobId, jobId))
    .groupBy(segments.locale);
  return rows;
}

export async function pipelineTokenUsage(jobId: string) {
  const [row] = await db
    .select({
      inputTokens: sql<number>`coalesce(sum(${chunks.inputTokens}), 0)::int`,
      outputTokens: sql<number>`coalesce(sum(${chunks.outputTokens}), 0)::int`,
      chunkCount: sql<number>`count(*)::int`,
      failedChunks: sql<number>`(count(*) filter (where ${chunks.status} = 'failed'))::int`,
    })
    .from(chunks)
    .where(eq(chunks.jobId, jobId));
  return row ?? { inputTokens: 0, outputTokens: 0, chunkCount: 0, failedChunks: 0 };
}
