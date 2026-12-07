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
import { apiErrorResponse, forbiddenResponse, notFoundResponse } from "@/api/response.schema";
import { fromCanonicalSlackChannelId } from "@/lib/agents/slack/channel-query";
import { getSlackBotTokenForOrganization } from "@/lib/agents/slack/post-channel-message";
import { listSlackChannels } from "@/lib/agents/slack/search-channels";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { fromThrowableAsync, isErr } from "@/lib/primitives/result/results";

const logger = createLogger("visual-workflow-slack-channels");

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
      const organizationId = c.var.auth.organization.localOrganizationId;

      const tokenResult = await fromThrowableAsync(getSlackBotTokenForOrganization(organizationId));
      if (isErr(tokenResult)) {
        logger.error(
          { organizationId, err: serializeErrorForLog(tokenResult.error) },
          "slack bot unavailable for channel list",
        );
        return apiErrorResponse(c, 502, "slack_channels_unavailable");
      }
      if (!tokenResult.value) {
        return notFoundResponse(c, "slack_not_connected");
      }

      const channelsResult = await listSlackChannels({
        botToken: tokenResult.value,
        signal: c.req.raw.signal,
      });
      if (isErr(channelsResult)) {
        const error = channelsResult.error;
        logger.error(
          {
            organizationId,
            errorCode: error.code,
            ...(error.code === "slack_api_error" ? { slackError: error.slackError } : {}),
            ...(error.code === "slack_http_error" ? { status: error.status } : {}),
            ...(error.code === "bot_unavailable" ? { err: serializeErrorForLog(error.cause) } : {}),
          },
          "slack channel list failed",
        );
        // A connection made before the bot asked to read channels must be connected again.
        if (error.code === "slack_api_error" && error.slackError === "missing_scope") {
          return apiErrorResponse(c, 409, "slack_reconnect_required");
        }
        return apiErrorResponse(c, 502, "slack_channels_unavailable");
      }

      return c.json(
        {
          channels: channelsResult.value.map((channel) => ({
            // The id a step's Channel setting holds, without the `slack:` prefix.
            id: fromCanonicalSlackChannelId(channel.id),
            name: channel.name,
            isPrivate: channel.private,
          })),
        },
        200,
      );
    });
}
