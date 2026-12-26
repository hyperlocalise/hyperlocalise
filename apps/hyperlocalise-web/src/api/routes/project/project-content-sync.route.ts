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
import { Hono } from "hono";
import { validator } from "hono/validator";

import { isProjectMutationAllowed } from "@/api/auth/capability-guards";
import { isWorkspaceOperatorRole } from "@/api/auth/roles";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { validationErrorResponse } from "@/api/errors";
import {
  badRequestResponse,
  conflictResponse,
  notFoundResponse,
  type JsonContext,
} from "@/api/response.schema";
import {
  getOwnedProjectRecord,
  projectForbiddenResponse,
  projectNotFoundResponse,
} from "@/api/routes/project/project.shared";
import { isErr } from "@/lib/primitives/result/results";
import {
  addProjectSync,
  changeProjectSync,
  publicOrigin,
  readProjectSync,
  removeProjectSync,
  startProjectSync,
  type SyncRequestError,
} from "@/lib/projects/content-sync/manage-syncs";
import { getProjectContentSources } from "@/lib/projects/content-sync/project-content-sources";
import { loadSyncConnections } from "@/lib/projects/content-sync/sync-connections";
import type { ProjectContentSyncQueue } from "@/lib/workflow/types";
import { createProjectContentSyncQueue } from "@/workflows/adapters";

import {
  projectContentSyncParamsSchema,
  projectContentSyncQuerySchema,
  saveProjectContentSyncBodySchema,
  syncConnectionsQuerySchema,
} from "./project-content-sync.schema";

const validateConnectionsQuery = validator("query", (value, c) => {
  const parsed = syncConnectionsQuerySchema.safeParse({
    syncId: value.syncId || undefined,
    gitlabConnectionId: value.gitlabConnectionId || undefined,
    contentfulConnectionId: value.contentfulConnectionId || undefined,
  });
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_content_sync_connections_query",
      "Invalid connection",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateParams = validator("param", (value, c) => {
  const parsed = projectContentSyncParamsSchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_project_params",
      "Invalid project",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateSyncQuery = validator("query", (value, c) => {
  const parsed = projectContentSyncQuerySchema.safeParse({ syncId: value.syncId || undefined });
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_content_sync_query",
      "Invalid sync",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateSaveBody = validator("json", (value, c) => {
  const parsed = saveProjectContentSyncBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_content_sync_payload",
      "Invalid sync settings",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

async function requireNativeProject(auth: AuthVariables["auth"], projectId: string) {
  const project = await getOwnedProjectRecord(auth, projectId);
  if (!project) {
    return { kind: "missing" as const };
  }
  if (project.source !== "native") {
    return { kind: "unsupported" as const };
  }
  return { kind: "ok" as const, project };
}

function projectUnavailableResponse(c: JsonContext, kind: "missing" | "unsupported") {
  return kind === "missing"
    ? projectNotFoundResponse(c)
    : badRequestResponse(c, "content_sync_not_supported", "Sync is for native projects");
}

function targetOf(project: { id: string; organizationId: string }, syncId?: string) {
  return { organizationId: project.organizationId, projectId: project.id, syncId };
}

function syncErrorResponse(c: JsonContext, error: SyncRequestError) {
  switch (error.status) {
    case 404:
      return notFoundResponse(c, error.code, error.message);
    case 409:
      return conflictResponse(c, error.code, error.message, error.details);
    default:
      return badRequestResponse(c, error.code, error.message);
  }
}

export function createProjectContentSyncRoutes(
  options: { projectContentSyncQueue?: ProjectContentSyncQueue } = {},
) {
  const queue = options.projectContentSyncQueue ?? createProjectContentSyncQueue();

  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", validateParams, validateSyncQuery, async (c) => {
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }
      const read = await readProjectSync(targetOf(resolved.project, c.req.valid("query").syncId));
      return isErr(read)
        ? syncErrorResponse(c, read.error)
        : c.json({ contentSync: read.value }, 200);
    })
    .get("/sources", validateParams, async (c) => {
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }

      const contentSources = await getProjectContentSources({
        organizationId: resolved.project.organizationId,
        projectId: resolved.project.id,
        includeManaged: isWorkspaceOperatorRole(c.var.auth.membership.role),
      });
      return c.json({ contentSources }, 200);
    })
    .get("/connections", validateParams, validateConnectionsQuery, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }
      const connections = await loadSyncConnections({
        ...c.req.valid("query"),
        ...targetOf(resolved.project, c.req.valid("query").syncId),
        workosUserId: c.var.auth.user.workosUserId,
      });
      return c.json(connections, 200);
    })
    .post("/", validateParams, validateSaveBody, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }
      const saved = await addProjectSync({
        ...targetOf(resolved.project),
        body: c.req.valid("json"),
        user: c.var.auth.user,
        origin: publicOrigin(c.req.url),
      });
      return isErr(saved) ? syncErrorResponse(c, saved.error) : c.json({ sync: saved.value }, 201);
    })
    .put("/", validateParams, validateSyncQuery, validateSaveBody, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }
      const saved = await changeProjectSync({
        ...targetOf(resolved.project, c.req.valid("query").syncId),
        body: c.req.valid("json"),
        user: c.var.auth.user,
        origin: publicOrigin(c.req.url),
      });
      return isErr(saved) ? syncErrorResponse(c, saved.error) : c.json({ sync: saved.value }, 200);
    })
    .delete("/", validateParams, validateSyncQuery, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }
      const removed = await removeProjectSync({
        ...targetOf(resolved.project, c.req.valid("query").syncId),
        localUserId: c.var.auth.user.localUserId,
        origin: publicOrigin(c.req.url),
      });
      return isErr(removed) ? syncErrorResponse(c, removed.error) : c.body(null, 204);
    })
    .post("/runs", validateParams, validateSyncQuery, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }
      const started = await startProjectSync({
        ...targetOf(resolved.project, c.req.valid("query").syncId),
        localUserId: c.var.auth.user.localUserId,
        queue,
      });
      return isErr(started)
        ? syncErrorResponse(c, started.error)
        : c.json({ run: started.value }, 202);
    });
}
