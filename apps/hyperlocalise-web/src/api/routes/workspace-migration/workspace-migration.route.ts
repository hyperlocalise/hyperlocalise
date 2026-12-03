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

import { hasCapability } from "@/api/auth/policy";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { validationErrorResponse } from "@/api/errors";
import {
  conflictResponse,
  forbiddenResponse,
  notFoundResponse,
  serviceUnavailableResponse,
  type JsonContext,
} from "@/api/response.schema";
import {
  listMigratableProjects,
  listWorkspaceMigrations,
  previewProjectMigration,
  recordLibraryMigration,
  startProjectMigrations,
  type MigrationConnectionError,
} from "@/lib/projects/migration/workspace-migration-service";
import { isErr } from "@/lib/primitives/result/results";
import type { ProjectMigrationQueue } from "@/lib/workflow/types";

import {
  projectPreviewParamsSchema,
  recordLibraryMigrationBodySchema,
  startProjectMigrationsBodySchema,
} from "./workspace-migration.schema";

/** Moving content creates projects and libraries, so it takes workspace management rights. */
const MIGRATION_CAPABILITY = "workspace:update";

const validateStartBody = validator("json", (value, c) => {
  const parsed = startProjectMigrationsBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_migration_payload",
      "Choose at least one project to move",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateLibraryBody = validator("json", (value, c) => {
  const parsed = recordLibraryMigrationBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_migration_payload",
      "Invalid migration record",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validatePreviewParams = validator("param", (value, c) => {
  const parsed = projectPreviewParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : notFoundResponse(c, "migration_project_not_found");
});

function connectionErrorResponse(c: JsonContext, error: MigrationConnectionError) {
  switch (error.code) {
    case "migration_not_connected":
      return conflictResponse(c, error.code, "Connect the platform you are moving from first.");
    case "migration_unsupported":
      return conflictResponse(
        c,
        error.code,
        "Moving projects from this platform is not available yet.",
      );
    case "migration_connection_required":
      return conflictResponse(
        c,
        error.code,
        "Connect your own account to the platform you are moving from, then try again.",
      );
    case "migration_connection_failed":
      return serviceUnavailableResponse(
        c,
        error.code,
        "Could not reach the platform you are moving from. Try again in a moment.",
      );
  }
}

export function createWorkspaceMigrationRoutes(options: {
  projectMigrationQueue: ProjectMigrationQueue;
}) {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      if (!hasCapability(c.var.auth.membership.role, MIGRATION_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const listed = await listWorkspaceMigrations(c.var.auth.organization.localOrganizationId);
      return c.json(listed, 200);
    })
    .get("/projects", async (c) => {
      if (!hasCapability(c.var.auth.membership.role, MIGRATION_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const listed = await listMigratableProjects({
        organizationId: c.var.auth.organization.localOrganizationId,
        actorUserId: c.var.auth.user.localUserId,
      });
      if (isErr(listed)) return connectionErrorResponse(c, listed.error);
      return c.json(listed.value, 200);
    })
    .get("/projects/:externalProjectId/preview", validatePreviewParams, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, MIGRATION_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const preview = await previewProjectMigration({
        organizationId: c.var.auth.organization.localOrganizationId,
        actorUserId: c.var.auth.user.localUserId,
        externalProjectId: c.req.valid("param").externalProjectId,
      });
      if (isErr(preview)) {
        if (preview.error.code === "migration_project_not_found") {
          return notFoundResponse(c, preview.error.code, "That project is no longer available.");
        }
        return connectionErrorResponse(c, preview.error);
      }
      return c.json({ preview: preview.value }, 200);
    })
    .post("/projects", validateStartBody, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, MIGRATION_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const body = c.req.valid("json");
      const started = await startProjectMigrations({
        organizationId: c.var.auth.organization.localOrganizationId,
        actorUserId: c.var.auth.user.localUserId,
        externalProjectIds: body.externalProjectIds,
        // Only approved translations move: the translation import saves everything as approved, so
        // bringing unreviewed ones would approve them by mistake.
        options: { translations: "approved", includeBranches: body.includeBranches },
        queue: options.projectMigrationQueue,
      });
      if (isErr(started)) return connectionErrorResponse(c, started.error);
      return c.json(started.value, 202);
    })
    .post("/library", validateLibraryBody, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, MIGRATION_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const recorded = await recordLibraryMigration({
        organizationId: c.var.auth.organization.localOrganizationId,
        actorUserId: c.var.auth.user.localUserId,
        ...c.req.valid("json"),
      });
      if (isErr(recorded)) return connectionErrorResponse(c, recorded.error);
      return c.json({ migration: recorded.value }, 201);
    });
}
