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
import { eq } from "drizzle-orm";
import { z } from "zod";

import {
  projectContentSyncQuerySchema,
  saveProjectContentSyncBodySchema,
  syncConnectionsQuerySchema,
} from "@/api/routes/project/project-content-sync.schema";
import { db, schema } from "@/lib/database/client";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { isErr } from "@/lib/primitives/result/results";
import {
  addProjectSync,
  changeProjectSync,
  readProjectSync,
  removeProjectSync,
  startProjectSync,
  type SyncRequestError,
} from "@/lib/projects/content-sync/manage-syncs";
import { getProjectContentSources } from "@/lib/projects/content-sync/project-content-sources";
import { loadSyncConnections } from "@/lib/projects/content-sync/sync-connections";
import { fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";
import type { ProjectContentSyncQueue } from "@/lib/workflow/types";
import {
  discoverZendeskHelpCenter,
  getZendeskConnection,
  loadZendeskClient,
} from "@/lib/zendesk/connections";

const IRIS_SYNC_ACTIONS = [
  "content_sync_get",
  "content_sync_sources",
  "content_sync_connections",
  "content_sync_zendesk_sections",
  "content_sync_create",
  "content_sync_update",
  "content_sync_delete",
  "content_sync_run",
] as const;

export type IrisSyncAction = (typeof IRIS_SYNC_ACTIONS)[number];

export function isIrisSyncAction(action: string): action is IrisSyncAction {
  return (IRIS_SYNC_ACTIONS as readonly string[]).includes(action);
}

/** Everyone who can open the project sees its syncs; all else is for those who manage it. */
export function syncActionOnlyReads(action: string) {
  return action === "content_sync_get" || action === "content_sync_sources";
}

export type IrisSyncActionCaller = {
  project: { id: string; organizationId: string };
  userId: string;
  /** Managers see syncs that live in workspace pages only they can open. */
  includeManaged: boolean;
};

export type IrisSyncActionDeps = {
  projectContentSyncQueue: ProjectContentSyncQueue;
  /** Where a repository's push webhook delivers to (`publicOrigin`). */
  origin: string;
};

const INVALID_SYNC = fail(400, "invalid_request_body", "The sync's settings are invalid");

// The form knows this code from the web app's own route.
const INVALID_SAVE = fail(400, "invalid_content_sync_payload", "The sync's settings are invalid");

const zendeskSectionsSchema = z.object({ connectionId: z.string().uuid() });

function syncFailure({ status, code, message, details }: SyncRequestError): ActionResult {
  return fail(status, code, message ?? "Sync not found", details);
}

/** The person as WorkOS knows them: some services are read with their own account there. */
async function loadSyncUser(userId: string) {
  const [user] = await db
    .select({ workosUserId: schema.users.workosUserId })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  return user ? { localUserId: userId, workosUserId: user.workosUserId } : null;
}

/** The Sync page for Iris, through go-svc: what the web app's own content-sync routes do. */
export async function runIrisSyncAction(
  action: IrisSyncAction,
  caller: IrisSyncActionCaller,
  payload: Record<string, unknown>,
  deps: IrisSyncActionDeps,
): Promise<ActionResult> {
  const query = projectContentSyncQuerySchema.safeParse(payload);
  if (!query.success) return INVALID_SYNC;
  const target = {
    organizationId: caller.project.organizationId,
    projectId: caller.project.id,
    syncId: query.data.syncId,
  };

  switch (action) {
    case "content_sync_get": {
      const read = await readProjectSync(target);
      return isErr(read) ? syncFailure(read.error) : ok({ contentSync: read.value });
    }
    case "content_sync_sources":
      return ok({
        contentSources: await getProjectContentSources({
          organizationId: target.organizationId,
          projectId: target.projectId,
          includeManaged: caller.includeManaged,
        }),
      });
    case "content_sync_connections": {
      const connections = syncConnectionsQuerySchema.safeParse(payload);
      const user = await loadSyncUser(caller.userId);
      if (!connections.success || !user) return INVALID_SYNC;
      return ok(
        await loadSyncConnections({
          ...connections.data,
          ...target,
          workosUserId: user.workosUserId,
        }),
      );
    }
    case "content_sync_zendesk_sections":
      return listZendeskSections(target.organizationId, payload);
    case "content_sync_create":
    case "content_sync_update": {
      const body = saveProjectContentSyncBodySchema.safeParse(payload);
      const user = await loadSyncUser(caller.userId);
      if (!body.success || !user) return INVALID_SAVE;
      const adds = action === "content_sync_create";
      const input = { ...target, body: body.data, user, origin: deps.origin };
      const saved = await (adds ? addProjectSync(input) : changeProjectSync(input));
      return isErr(saved) ? syncFailure(saved.error) : ok({ sync: saved.value }, adds ? 201 : 200);
    }
    case "content_sync_delete": {
      const removed = await removeProjectSync({
        ...target,
        localUserId: caller.userId,
        origin: deps.origin,
      });
      return isErr(removed) ? syncFailure(removed.error) : ok({ deleted: true });
    }
    case "content_sync_run": {
      const started = await startProjectSync({
        ...target,
        localUserId: caller.userId,
        queue: deps.projectContentSyncQueue,
      });
      return isErr(started) ? syncFailure(started.error) : ok({ run: started.value }, 202);
    }
    default:
      return assertNever(action);
  }
}

/** The Help Center sections a Zendesk sync can bring in. */
async function listZendeskSections(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const query = zendeskSectionsSchema.safeParse(payload);
  if (!query.success) {
    return fail(400, "invalid_request_body", "A Zendesk connection is required");
  }
  const connection = { organizationId, connectionId: query.data.connectionId };
  if (!(await getZendeskConnection(connection))) {
    return fail(404, "zendesk_connection_not_found", "Zendesk connection not found");
  }
  const { client } = await loadZendeskClient(connection);
  const discovered = await discoverZendeskHelpCenter(client);
  return isErr(discovered)
    ? fail(400, discovered.error.code, discovered.error.message)
    : ok({ zendeskHelpCenter: discovered.value });
}
