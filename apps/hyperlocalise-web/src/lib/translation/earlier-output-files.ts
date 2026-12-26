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
import { and, desc, eq, notInArray, sql } from "drizzle-orm";

import { schema, type DatabaseTransaction } from "@/lib/database/client";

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
