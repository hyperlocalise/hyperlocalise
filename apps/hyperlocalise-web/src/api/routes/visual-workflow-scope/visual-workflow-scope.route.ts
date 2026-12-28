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

import { isWorkspaceOperatorRole } from "@/api/auth/roles";
import { canAccessProject } from "@/api/auth/team-access";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { createAutumnBooleanFeatureMiddleware } from "@/api/middleware/autumn-boolean-feature";
import { badRequestResponse, forbiddenResponse, notFoundResponse } from "@/api/response.schema";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { isErr } from "@/lib/primitives/result/results";
import { previewWorkScope, STEP_SCOPE_ERROR } from "@/lib/visual-workflows/runtime/scope-preview";

import { scopePreviewBodySchema } from "./visual-workflow-scope.schema";

/** The live count under a step's What line: what its scope covers in the project right now. */
export function createVisualWorkflowScopeRoutes() {
  const requireAutomationWorkflow = createAutumnBooleanFeatureMiddleware(
    autumnFeatureIds.automationWorkflow,
    "Automation Workflow is not included in your current plan.",
  );

  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .use("*", async (c, next) => {
      if (!isWorkspaceOperatorRole(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }
      return next();
    })
    .use("*", requireAutomationWorkflow)
    .post(
      "/preview",
      validator("json", (value, c) => {
        const parsed = scopePreviewBodySchema.safeParse(value);
        if (!parsed.success) {
          return badRequestResponse(
            c,
            "invalid_scope_preview_payload",
            "Scope preview payload is invalid.",
            parsed.error.flatten(),
          );
        }
        return parsed.data;
      }),
      async (c) => {
        const body = c.req.valid("json");
        // Before the project is looked up: a step's own scope is refused whatever the project.
        if (body.scope.files.mode === "step") {
          return badRequestResponse(c, STEP_SCOPE_ERROR.code, STEP_SCOPE_ERROR.message);
        }
        const project = await canAccessProject(c.var.auth, body.projectId);
        if (!project) return notFoundResponse(c, "project_not_found");

        const preview = await previewWorkScope({
          ...body,
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: project.id,
        });
        if (isErr(preview)) {
          return preview.error.code === "project_not_found"
            ? notFoundResponse(c, preview.error.code)
            : badRequestResponse(c, preview.error.code, preview.error.message);
        }
        return c.json({ preview: preview.value }, 200);
      },
    );
}
