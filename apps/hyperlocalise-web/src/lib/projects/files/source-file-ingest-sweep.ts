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
import { and, asc, eq, gt, lt, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import type { SourceFileIngestQueue } from "@/lib/workflow/types";

import { enqueueSourceFileIngestAfterUpload } from "./source-file-ingest";

const logger = createLogger("source-file-ingest-sweep");

/**
 * An upload whose ingest has not started this long after it was stored lost its enqueue (the
 * upload answers before the enqueue settles, and a failed enqueue is only logged). Long enough
 * that a run still waiting in the queue is rarely enqueued twice; a second run finds the version
 * claimed and does nothing.
 */
export const STRANDED_SOURCE_INGEST_AFTER_MS = 10 * 60 * 1000;
/** Older uploads are left alone: nobody is waiting on them, and a broken one stops retrying. */
export const STRANDED_SOURCE_INGEST_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const ENQUEUE_CONCURRENCY = 5;

/**
 * Enqueues ingest again for the latest version of each file that is still `pending` after
 * `STRANDED_SOURCE_INGEST_AFTER_MS`. Repository syncs retry their own versions; this covers
 * uploads by hand and through the API, which nothing else retries. Older versions of a file are
 * skipped: ingest would only mark them superseded.
 */
export async function requeueStrandedSourceFileIngests(input: {
  limit: number;
  queue?: SourceFileIngestQueue;
  now?: Date;
}): Promise<{ stranded: number; requeued: number; failed: number }> {
  const now = input.now ?? new Date();
  const versions = schema.repositorySourceFileVersions;
  const stranded = await db
    .select({
      id: versions.id,
      organizationId: versions.organizationId,
      projectId: versions.projectId,
      storedFileId: versions.storedFileId,
      sourcePath: versions.sourcePath,
      sourceHash: versions.sourceHash,
    })
    .from(versions)
    .where(
      and(
        eq(versions.ingestState, "pending"),
        lt(versions.createdAt, new Date(now.getTime() - STRANDED_SOURCE_INGEST_AFTER_MS)),
        gt(versions.createdAt, new Date(now.getTime() - STRANDED_SOURCE_INGEST_WINDOW_MS)),
        sql`not exists (
          select 1 from ${versions} newer
          where newer.repository_source_file_id = ${versions.repositorySourceFileId}
            and (newer.created_at, newer.id) > (${versions.createdAt}, ${versions.id})
        )`,
      ),
    )
    .orderBy(asc(versions.createdAt), asc(versions.id))
    .limit(input.limit);

  const outcomes = await mapWithConcurrency(stranded, ENQUEUE_CONCURRENCY, async (version) => {
    try {
      await enqueueSourceFileIngestAfterUpload({
        organizationId: version.organizationId,
        projectId: version.projectId,
        storedFileId: version.storedFileId,
        sourceFileVersionId: version.id,
        sourcePath: version.sourcePath,
        sourceHash: version.sourceHash,
        ...(input.queue ? { queue: input.queue } : {}),
      });
      return true;
    } catch (error) {
      logger.warn(
        {
          projectId: version.projectId,
          sourceFileVersionId: version.id,
          error: error instanceof Error ? error.message : "unknown",
        },
        "stranded source ingest could not be enqueued",
      );
      return false;
    }
  });
  const requeued = outcomes.filter(Boolean).length;
  return { stranded: stranded.length, requeued, failed: stranded.length - requeued };
}
