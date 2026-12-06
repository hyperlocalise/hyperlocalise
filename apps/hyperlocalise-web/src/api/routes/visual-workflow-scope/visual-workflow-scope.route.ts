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
import { and, desc, eq, or } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";

import { isWorkspaceOperatorRole } from "@/api/auth/roles";
import { canAccessProject } from "@/api/auth/team-access";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { createAutumnBooleanFeatureMiddleware } from "@/api/middleware/autumn-boolean-feature";
import { badRequestResponse, forbiddenResponse, notFoundResponse } from "@/api/response.schema";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import { resolveWorkScope } from "@/lib/visual-workflows/runtime/work-scope";

import { SCOPE_PREVIEW_FILE_LIMIT, scopePreviewBodySchema } from "./visual-workflow-scope.schema";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The trigger payload a run for one sync or upload would carry, as far as a scope reads it: the
 * batch's files and branch. A batch is the file versions sharing a `workflow_run_id`, or one
 * version alone when it has none. Without `batchId` the project's most recent batch is used.
 */
async function batchTriggerPayload(input: {
  organizationId: string;
  projectId: string;
  batchId?: string;
}): Promise<Record<string, unknown>> {
  const versions = schema.repositorySourceFileVersions;
  const files = schema.repositorySourceFiles;
  const inProject = and(
    eq(versions.organizationId, input.organizationId),
    eq(versions.projectId, input.projectId),
  );
  let batchId = input.batchId;
  if (!batchId) {
    const [latest] = await db
      .select({ id: versions.id, workflowRunId: versions.workflowRunId })
      .from(versions)
      .where(inProject)
      .orderBy(desc(versions.createdAt), desc(versions.id))
      .limit(1);
    if (!latest) return {};
    batchId = latest.workflowRunId ?? latest.id;
  }
  const rows = await db
    .select({
      sourceFileId: versions.storedFileId,
      sourceFileVersionId: versions.id,
      repositorySourceFileId: versions.repositorySourceFileId,
      path: versions.sourcePath,
      branch: files.branchName,
    })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .where(
      and(
        inProject,
        UUID_PATTERN.test(batchId)
          ? or(eq(versions.workflowRunId, batchId), eq(versions.id, batchId))
          : eq(versions.workflowRunId, batchId),
      ),
    )
    .orderBy(versions.sourcePath, versions.id);
  if (rows.length === 0) return {};
  return {
    projectId: input.projectId,
    batch: { id: batchId, branch: rows[0]!.branch },
    files: rows.map(({ branch: _branch, ...file }) => file),
    count: rows.length,
  };
}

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
        // A step's files cannot be known before the run; the editor sends that step's scope.
        if (body.scope.files.mode === "step") {
          return badRequestResponse(
            c,
            "scope_step_not_supported",
            "Send the scope of the step the files come from.",
          );
        }
        const project = await canAccessProject(c.var.auth, body.projectId);
        if (!project) return notFoundResponse(c, "project_not_found");

        const organizationId = c.var.auth.organization.localOrganizationId;
        const readsBatch =
          body.scope.files.mode === "trigger" || body.scope.strings.changedInBatch === true;
        const resolved = await resolveWorkScope({
          countOnly: true,
          organizationId,
          projectId: project.id,
          scope: body.scope,
          trigger: readsBatch
            ? await batchTriggerPayload({
                organizationId,
                projectId: project.id,
                batchId: body.batchId,
              })
            : {},
          nodes: {},
        });
        if (isErr(resolved)) {
          return resolved.error.code === "project_not_found"
            ? notFoundResponse(c, resolved.error.code)
            : badRequestResponse(c, resolved.error.code, resolved.error.message);
        }
        const work = resolved.value;
        return c.json(
          {
            preview: {
              counts: work.counts,
              languages: work.languages,
              files: work.files
                .slice(0, SCOPE_PREVIEW_FILE_LIMIT)
                .map((file) => ({ path: file.path, name: file.name })),
            },
          },
          200,
        );
      },
    );
}
