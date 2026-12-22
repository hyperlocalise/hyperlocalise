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

/** Months after the current one that always have a `work_ledger` partition. */
export const WORK_LEDGER_PARTITION_MONTHS_AHEAD = 12;

/** Creates the missing monthly `work_ledger` partitions. Does nothing when they all exist. */
export async function ensureWorkLedgerPartitions(
  database: DatabaseClient = db,
): Promise<{ created: number }> {
  const result = await database.execute<{ created: number }>(
    sql`SELECT ensure_work_ledger_partitions(${WORK_LEDGER_PARTITION_MONTHS_AHEAD}::integer) AS created`,
  );
  return { created: Number(result.rows[0]?.created ?? 0) };
}
