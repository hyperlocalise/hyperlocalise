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
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";

import { isWorkspaceOperatorRole } from "@/api/auth/roles";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { createAutumnBooleanFeatureMiddleware } from "@/api/middleware/autumn-boolean-feature";
import { badRequestResponse, forbiddenResponse, notFoundResponse } from "@/api/response.schema";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { db, schema } from "@/lib/database/client";
import {
  listRecentSourceUploadBatches,
  readSourceBatchTriggerData,
} from "@/lib/visual-workflows/dispatch/source-batch";
import { getVisualWorkflowTriggerNode } from "@/lib/visual-workflows/dispatch/trigger-matching";
import { getVisualWorkflowById } from "@/lib/visual-workflows/visual-workflows";

import {
  listVisualWorkflowBatchesQuerySchema,
  visualWorkflowBatchParamSchema,
  visualWorkflowBatchTriggerDataQuerySchema,
} from "./visual-workflow-batches.schema";

const validateListQuery = validator("query", (value, c) => {
  const parsed = listVisualWorkflowBatchesQuerySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_query_params",
      "Query parameters are invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateBatchParams = validator("param", (value, c) => {
  const parsed = visualWorkflowBatchParamSchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(c, "invalid_batch_id");
  }
  return parsed.data;
});

const validateTriggerDataQuery = validator("query", (value, c) => {
  const parsed = visualWorkflowBatchTriggerDataQuerySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_query_params",
      "Query parameters are invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

async function projectExists(organizationId: string, projectId: string): Promise<boolean> {
  const [project] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(
      and(eq(schema.projects.organizationId, organizationId), eq(schema.projects.id, projectId)),
    )
    .limit(1);
  return Boolean(project);
}

/** A project's recent syncs and uploads, for trying a workflow against one of them. */
export function createVisualWorkflowBatchRoutes() {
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
    .get("/", validateListQuery, async (c) => {
      const { projectId } = c.req.valid("query");
      const organizationId = c.var.auth.organization.localOrganizationId;
      if (!(await projectExists(organizationId, projectId))) {
        return notFoundResponse(c, "project_not_found");
      }

      const batches = await listRecentSourceUploadBatches({ organizationId, projectId });
      return c.json({ batches }, 200);
    })
    .get("/:batchId/trigger-data", validateBatchParams, validateTriggerDataQuery, async (c) => {
      const { batchId } = c.req.valid("param");
      const { projectId, workflowId } = c.req.valid("query");
      const organizationId = c.var.auth.organization.localOrganizationId;

      let trigger: Parameters<typeof readSourceBatchTriggerData>[0]["trigger"];
      if (workflowId) {
        const workflow = await getVisualWorkflowById({
          organizationId,
          visualWorkflowId: workflowId,
        });
        if (!workflow) {
          return notFoundResponse(c, "visual_workflow_not_found");
        }
        // The workflow as it is being edited, since this is for trying it out.
        const config = getVisualWorkflowTriggerNode(workflow.definition)?.config;
        if (config?.kind === "trigger.source_upload") {
          trigger = config;
        }
      }

      const triggerData = await readSourceBatchTriggerData({
        organizationId,
        projectId,
        batchId,
        trigger,
      });
      if (!triggerData) {
        return notFoundResponse(c, "batch_not_found");
      }
      return c.json({ triggerData }, 200);
    });
}
