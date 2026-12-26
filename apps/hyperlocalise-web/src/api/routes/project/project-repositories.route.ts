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
import { canAccessProject } from "@/api/auth/team-access";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { validationErrorResponse } from "@/api/errors";
import { badRequestResponse } from "@/api/response.schema";
import {
  getOwnedProjectRecord,
  projectForbiddenResponse,
  projectNotFoundResponse,
} from "@/api/routes/project/project.shared";
import { projectRepositoryService } from "@/lib/projects/repositories/project-repository-service";

import {
  projectRepositoriesParamsSchema,
  saveProjectRepositoriesBodySchema,
} from "./project-repositories.schema";

const validateParams = validator("param", (value, c) => {
  const parsed = projectRepositoriesParamsSchema.safeParse(value);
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

const validateSaveBody = validator("json", (value, c) => {
  const parsed = saveProjectRepositoriesBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_project_repositories_payload",
      "Invalid repositories",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

/**
 * The code repositories a project's strings are used in. `GET` answers for any project the member
 * can open, with the workspace fallback for projects that link none (TMS projects included);
 * `PUT` is for native projects.
 */
export function createProjectRepositoryRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", validateParams, async (c) => {
      const { projectId } = c.req.valid("param");
      const accessible = await canAccessProject(c.var.auth, projectId, { includeGrants: true });
      if (!accessible) {
        return projectNotFoundResponse(c);
      }
      const project = await getOwnedProjectRecord(c.var.auth, projectId, { includeGrants: true });
      const scope = await projectRepositoryService.resolveScope({
        organizationId: c.var.auth.organization.localOrganizationId,
        projectId: project?.id ?? null,
      });
      return c.json(
        {
          projectRepositories: {
            source: scope.source,
            editable: project?.source === "native",
            repositories: scope.repositories,
          },
        },
        200,
      );
    })
    .put("/", validateParams, validateSaveBody, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const project = await getOwnedProjectRecord(c.var.auth, c.req.valid("param").projectId);
      if (!project) {
        return projectNotFoundResponse(c);
      }
      if (project.source !== "native") {
        return badRequestResponse(
          c,
          "project_repositories_not_supported",
          "Code repositories are for native projects",
        );
      }
      const repositories = await projectRepositoryService.replace({
        organizationId: project.organizationId,
        projectId: project.id,
        repositories: c.req.valid("json").repositories,
        userId: c.var.auth.user.localUserId,
      });
      const scope = await projectRepositoryService.resolveScope({
        organizationId: project.organizationId,
        projectId: project.id,
      });
      return c.json(
        {
          projectRepositories: {
            source: repositories.length > 0 ? ("project" as const) : scope.source,
            editable: true,
            repositories: scope.repositories,
          },
        },
        200,
      );
    });
}
