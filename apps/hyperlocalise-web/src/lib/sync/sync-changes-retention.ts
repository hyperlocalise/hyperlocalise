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
import { sql } from "drizzle-orm";

import { db, type DatabaseClient } from "@/lib/database/client";

/** Days `sync_changes` keeps a row. A client whose cursor is older re-snapshots. */
export const SYNC_CHANGES_RETENTION_DAYS = 30;
/** Oldest rows one `prune_sync_changes` call checks, so no single statement runs long. */
export const SYNC_CHANGES_PRUNE_BATCH_SIZE = 10_000;
/** Batches one cron tick runs at most; the next tick carries on. */
export const SYNC_CHANGES_PRUNE_MAX_BATCHES = 50;

export type SyncChangesPruneResult = { deleted: number; batches: number };

/**
 * Deletes `sync_changes` rows past retention, a batch at a time, and records how far it got in
 * `sync_changes_retention` so the feed can tell an expired cursor (HL-1098).
 */
export async function pruneSyncChanges(
  options: { database?: DatabaseClient; maxBatches?: number; batchSize?: number } = {},
): Promise<SyncChangesPruneResult> {
  const database = options.database ?? db;
  const maxBatches = options.maxBatches ?? SYNC_CHANGES_PRUNE_MAX_BATCHES;
  const batchSize = options.batchSize ?? SYNC_CHANGES_PRUNE_BATCH_SIZE;
  const retention = `${SYNC_CHANGES_RETENTION_DAYS} days`;
  let deleted = 0;
  let batches = 0;
  while (batches < maxBatches) {
    const result = await database.execute<{ deleted: number }>(
      sql`SELECT prune_sync_changes(${retention}::interval, ${batchSize}::integer) AS deleted`,
    );
    batches += 1;
    const pruned = Number(result.rows[0]?.deleted ?? 0);
    deleted += pruned;
    if (pruned < batchSize) break;
  }
  return { deleted, batches };
}
