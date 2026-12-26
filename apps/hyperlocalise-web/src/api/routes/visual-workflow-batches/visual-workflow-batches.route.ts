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
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { createAutumnBooleanFeatureMiddleware } from "@/api/middleware/autumn-boolean-feature";
import { badRequestResponse, forbiddenResponse, notFoundResponse } from "@/api/response.schema";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { isErr } from "@/lib/primitives/result/results";
import {
  listProjectBatches,
  readBatchTriggerData,
} from "@/lib/visual-workflows/dispatch/past-batches";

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
      const batches = await listProjectBatches({
        organizationId: c.var.auth.organization.localOrganizationId,
        projectId: c.req.valid("query").projectId,
      });
      return isErr(batches)
        ? notFoundResponse(c, batches.error.code)
        : c.json({ batches: batches.value }, 200);
    })
    .get("/:batchId/trigger-data", validateBatchParams, validateTriggerDataQuery, async (c) => {
      const triggerData = await readBatchTriggerData({
        organizationId: c.var.auth.organization.localOrganizationId,
        batchId: c.req.valid("param").batchId,
        ...c.req.valid("query"),
      });
      return isErr(triggerData)
        ? notFoundResponse(c, triggerData.error.code)
        : c.json({ triggerData: triggerData.value }, 200);
    });
}
