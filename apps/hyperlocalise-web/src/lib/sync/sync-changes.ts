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
 * `drizzle/0241_sync_changes_triggers.sql`. Logging this many rows adds about 0.1 s to a write
 * (HL-1137), so a lower number would only make clients re-snapshot more often.
 */
export const SYNC_CHANGES_RESET_THRESHOLD = 5000;

/** Who made a transaction's writes to synced tables. Mirrors `internal/synctag` in Go. */
export type SyncChangeActor =
  | { actorKind: "user"; actorUserId: string }
  | { actorKind: "agent" | "system"; actorUserId?: string | null };

/** A person when `userId` is set, the system otherwise. */
export function userOrSystemSyncActor(userId: string | null | undefined): SyncChangeActor {
  return userId ? { actorKind: "user", actorUserId: userId } : { actorKind: "system" };
}

/**
 * Tags a transaction's writes to synced tables for the Harmonia change log (HL-1098, HL-1105).
 * Call it inside the transaction, before its first write to `project_translations`,
 * `project_translation_keys`, `project_translation_comments` or `project_cat_segment_locks`.
 * `docs/contributing/synced-table-writers.mdx` lists every writer.
 *
 * - `actor` is stored on every log row the transaction writes, so the feed can say who made
 *   each change. A user actor needs `actorUserId`.
 * - `operationId` is stored on every log row the transaction writes.
 * - `bulk` marks one transaction of an operation that writes more rows than
 *   `SYNC_CHANGES_RESET_THRESHOLD` across several transactions. Each such transaction writes one
 *   reset marker per project instead of a row per change, and clients re-snapshot.
 *
 * All settings last until the transaction ends. A later call replaces the earlier tags for later
 * writes.
 */
export async function tagSyncChanges(
  tx: DatabaseTransaction,
  tags: { actor: SyncChangeActor; operationId?: string; bulk?: boolean },
): Promise<void> {
  const actorUserId = tags.actor.actorUserId ?? "";
  if (tags.actor.actorKind === "user" && !actorUserId) {
    throw new Error("tagSyncChanges: a user actor needs actorUserId");
  }
  await tx.execute(sql`SELECT
    set_config('sync.actor_kind', ${tags.actor.actorKind}, true),
    set_config('sync.actor_user_id', ${actorUserId}, true),
    set_config('sync.operation_id', ${tags.operationId ?? ""}, true),
    set_config('sync.bulk', ${tags.bulk ? "on" : ""}, true)`);
}
