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
import { schema, type DatabaseTransaction } from "@/lib/database/client";

import { SYNC_CHANGES_RESET_THRESHOLD, type SyncChangeActor } from "./sync-changes";

type QueryChangeScope = {
  organizationId: string;
  projectId: string;
  actor: SyncChangeActor;
};

const attribution = ({ organizationId, projectId, actor }: QueryChangeScope) => ({
  organizationId,
  projectId,
  actorKind: actor.actorKind,
  actorUserId: actor.actorUserId ?? null,
});

/**
 * Logs changed queries (`query`, with their column values) or replies (`query_reply`, with the state
 * of the agent's answer) for the Harmonia change log. No trigger does it for these tables, so call
 * it in the transaction that writes `issue_sheet_issues`, `issue_sheet_row_values`,
 * `issue_sheet_comments` or `issue_comment_agent_replies`.
 *
 * A deleted query takes its replies with it, so they need no entry. A deleted reply does not: name
 * the replies under it too. Mirrors `internal/querylog` in Go.
 */
export async function recordQueryChanges(
  tx: DatabaseTransaction,
  {
    kind,
    ids,
    deleted = false,
    ...scope
  }: QueryChangeScope & {
    kind: "query" | "query_reply";
    ids: readonly string[];
    deleted?: boolean;
  },
): Promise<void> {
  if (ids.length === 0) return;
  if (ids.length > SYNC_CHANGES_RESET_THRESHOLD) return recordQueryReset(tx, scope);
  await tx
    .insert(schema.syncChanges)
    .values(
      ids.map((entityId) => ({ ...attribution(scope), entityKind: kind, entityId, deleted })),
    );
}

/** Makes clients read all of a project's queries again, as after a column was deleted. */
export async function recordQueryReset(
  tx: DatabaseTransaction,
  scope: QueryChangeScope,
): Promise<void> {
  await tx
    .insert(schema.syncChanges)
    .values({ ...attribution(scope), entityKind: "reset", resetFamily: "queries" });
}
