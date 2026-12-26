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

import { isWorkspaceOperatorRole } from "@/api/auth/roles";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { createAutumnBooleanFeatureMiddleware } from "@/api/middleware/autumn-boolean-feature";
import { apiErrorResponse, forbiddenResponse } from "@/api/response.schema";
import { listOrganizationSlackChannels } from "@/lib/agents/slack/organization-channels";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { isErr } from "@/lib/primitives/result/results";

/** The Slack channels a Send Slack message step can post to, for the editor's channel picker. */
export function createVisualWorkflowSlackChannelsRoutes() {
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
    .get("/", async (c) => {
      const channels = await listOrganizationSlackChannels({
        organizationId: c.var.auth.organization.localOrganizationId,
        signal: c.req.raw.signal,
      });
      return isErr(channels)
        ? apiErrorResponse(c, channels.error.status, channels.error.code)
        : c.json({ channels: channels.value }, 200);
    });
}
