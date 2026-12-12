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

import type { DatabaseTransaction } from "@/lib/database/client";

/**
 * Rows a transaction may log per project before the `sync_changes` triggers write one reset
 * marker in their place. Mirrors `sync_changes_reset_threshold()` in
 * `drizzle/0241_sync_changes_triggers.sql`; HL-1137 sets the final number.
 */
export const SYNC_CHANGES_RESET_THRESHOLD = 5000;

/**
 * Tags a transaction's writes to synced tables for the Harmonia change log (HL-1098).
 *
 * - `operationId` is stored on every log row the transaction writes.
 * - `bulk` marks one transaction of an operation that writes more rows than
 *   `SYNC_CHANGES_RESET_THRESHOLD` across several transactions. Each such transaction writes one
 *   reset marker per project instead of a row per change, and clients re-snapshot.
 *
 * Both settings last until the transaction ends.
 */
export async function tagSyncChanges(
  tx: DatabaseTransaction,
  tags: { operationId?: string; bulk?: boolean },
): Promise<void> {
  if (tags.operationId) {
    await tx.execute(sql`SELECT set_config('sync.operation_id', ${tags.operationId}, true)`);
  }
  if (tags.bulk) {
    await tx.execute(sql`SELECT set_config('sync.bulk', 'on', true)`);
  }
}
