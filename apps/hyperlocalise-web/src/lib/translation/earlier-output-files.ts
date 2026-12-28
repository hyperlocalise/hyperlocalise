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
import { and, desc, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";

import { schema, type DatabaseTransaction } from "@/lib/database/client";
import type { JobEventPayloads } from "@/lib/job-events/job-events-contract";
import type { IncompleteJobFile } from "@/lib/projects/jobs/job-failure-details";

/**
 * The files earlier runs of a file job made for languages the finishing run did not cover, so
 * retrying the languages left keeps the finished ones in the job's outcome. A run of the whole job
 * covers every language and has none. Matches `earlierOutputFiles` in
 * internal/filetranslation/joblifecycle/complete.go.
 */
export async function loadEarlierOutputFiles(
  tx: DatabaseTransaction,
  input: { jobId: string; coveredLocales: string[] },
): Promise<Array<{ fileId: string; locale: string; filename: string }>> {
  const { jobs, jobEvents, storedFiles } = schema;
  const rows = await tx
    .selectDistinctOn([jobEvents.locale], {
      fileId: storedFiles.id,
      locale: sql<string>`${jobEvents.locale}`,
      filename: storedFiles.filename,
    })
    .from(jobs)
    .innerJoin(jobEvents, and(eq(jobEvents.jobId, jobs.id), eq(jobEvents.type, "locale_completed")))
    .innerJoin(
      storedFiles,
      and(
        sql`${storedFiles.id} = ${jobEvents.payload}->>'fileId'`,
        eq(storedFiles.organizationId, jobs.organizationId),
      ),
    )
    .where(
      and(
        eq(jobs.id, input.jobId),
        sql`${jobs.inputPayload}->'targetLocales' ? ${jobEvents.locale}`,
        notInArray(jobEvents.locale, input.coveredLocales),
      ),
    )
    .orderBy(jobEvents.locale, desc(jobEvents.createdAt), desc(jobEvents.id));
  return rows;
}

/**
 * The latest incomplete file any run of the job made for each of `locales`, so a retry that fails or
 * does worse does not take it away. Matches `earlierIncompleteFiles` in
 * internal/filetranslation/joblifecycle/incomplete.go.
 */
export async function loadEarlierIncompleteFiles(
  tx: DatabaseTransaction,
  input: { jobId: string; locales: string[] },
): Promise<IncompleteJobFile[]> {
  if (input.locales.length === 0) return [];
  const { jobEvents, storedFiles } = schema;
  return tx
    .selectDistinctOn([jobEvents.locale], {
      fileId: storedFiles.id,
      locale: sql<string>`${jobEvents.locale}`,
      filename: storedFiles.filename,
      failedCount: sql<number>`coalesce((${jobEvents.payload}->>'failedCount')::int, 0)`,
      totalCount: sql<number>`coalesce((${jobEvents.payload}->>'totalCount')::int, 0)`,
    })
    .from(jobEvents)
    .innerJoin(
      storedFiles,
      and(
        sql`${storedFiles.id} = ${jobEvents.payload}->>'fileId'`,
        eq(storedFiles.organizationId, jobEvents.organizationId),
      ),
    )
    .where(
      and(
        eq(jobEvents.jobId, input.jobId),
        eq(jobEvents.type, "locale_failed"),
        inArray(jobEvents.locale, input.locales),
      ),
    )
    .orderBy(jobEvents.locale, desc(jobEvents.createdAt), desc(jobEvents.id));
}

/** The files of a partial result as a job's outcome holds them. */
export function partialResultFiles(
  result: Pick<PartialJobResult, "outputFiles" | "incompleteFiles">,
) {
  return {
    outputFiles: result.outputFiles,
    ...(result.incompleteFiles.length > 0 ? { incompleteFiles: result.incompleteFiles } : {}),
  };
}

/** What a file job has when only some of its languages are translated. */
export type PartialJobResult = {
  incompleteFiles: IncompleteJobFile[];
  outputFiles: Array<{ fileId: string; locale: string; filename: string }>;
  unfinishedLocales: string[];
};

/**
 * What a job already had when its last retry was of a succeeded job's unfinished languages, or null
 * for any other job. A language is finished when its latest outcome, in any run, is
 * `locale_completed`. Matches `ResultBeforeRetry` in internal/filetranslation/joblifecycle/retry.go.
 */
export async function loadResultBeforeRetry(
  tx: DatabaseTransaction,
  jobId: string,
): Promise<PartialJobResult | null> {
  const { jobs, jobEvents, storedFiles } = schema;
  const [lastRetry] = await tx
    .select({ payload: jobEvents.payload })
    .from(jobEvents)
    .where(and(eq(jobEvents.jobId, jobId), eq(jobEvents.type, "job_retried")))
    .orderBy(desc(jobEvents.createdAt), desc(jobEvents.id))
    .limit(1);
  const payload = lastRetry?.payload as JobEventPayloads["job_retried"] | undefined;
  if (payload?.previousStatus !== "succeeded") return null;

  const [job] = await tx
    .select({ inputPayload: jobs.inputPayload })
    .from(jobs)
    .where(eq(jobs.id, jobId))
    .limit(1);
  const targetLocales =
    (job?.inputPayload as { targetLocales?: string[] } | null | undefined)?.targetLocales ?? [];
  const outcomes = await tx
    .selectDistinctOn([jobEvents.locale], {
      locale: jobEvents.locale,
      type: jobEvents.type,
      fileId: storedFiles.id,
      filename: storedFiles.filename,
    })
    .from(jobEvents)
    .leftJoin(
      storedFiles,
      and(
        sql`${storedFiles.id} = ${jobEvents.payload}->>'fileId'`,
        eq(storedFiles.organizationId, jobEvents.organizationId),
      ),
    )
    .where(
      and(
        eq(jobEvents.jobId, jobId),
        inArray(jobEvents.type, ["locale_completed", "locale_failed"]),
        isNotNull(jobEvents.locale),
      ),
    )
    .orderBy(jobEvents.locale, desc(jobEvents.createdAt), desc(jobEvents.id));
  const finished = new Map(
    outcomes.flatMap((outcome) =>
      outcome.type === "locale_completed" ? [[outcome.locale, outcome] as const] : [],
    ),
  );
  const outputFiles = targetLocales.flatMap((locale) => {
    const file = finished.get(locale);
    return file?.fileId && file.filename
      ? [{ fileId: file.fileId, locale, filename: file.filename }]
      : [];
  });
  const unfinishedLocales = targetLocales.filter((locale) => !finished.has(locale));
  const incompleteFiles = await loadEarlierIncompleteFiles(tx, {
    jobId,
    locales: unfinishedLocales,
  });
  if (outputFiles.length === 0 && incompleteFiles.length === 0) return null;
  return { outputFiles, incompleteFiles, unfinishedLocales };
}
