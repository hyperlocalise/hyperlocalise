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

import { hasCapability } from "@/api/auth/policy";
import { type AuthVariables, workosAuthMiddleware } from "@/api/auth/workos";
import { apiErrorResponse, conflictResponse, notFoundResponse } from "@/api/response.schema";
import {
  connectSlackDirectMessages,
  disconnectSlackDirectMessages,
  getSlackDirectMessages,
  type SlackDirectMessages,
} from "@/lib/notifications/slack-connection";
import { isErr } from "@/lib/primitives/result/results";

/**
 * Someone's own notifications as Slack direct messages. Everyone in the workspace decides that for
 * themselves; connecting the workspace to Slack is `agent-slack`. Closed to vendors, as every
 * route that `vendor-access.ts` does not list.
 */
export function createSlackDirectMessagesRoutes() {
  const person = ({ organization, user }: AuthVariables["auth"]) => ({
    organizationId: organization.localOrganizationId,
    userId: user.localUserId,
  });
  const answer = (slack: SlackDirectMessages, { membership }: AuthVariables["auth"]) => ({
    slackDirectMessages: {
      ...slack,
      canConnectWorkspace: hasCapability(membership.role, "provider_credentials:write"),
    },
  });

  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      const { auth } = c.var;
      return c.json(answer(await getSlackDirectMessages(person(auth)), auth), 200);
    })
    .post("/", async (c) => {
      const { auth } = c.var;
      const result = await connectSlackDirectMessages({ ...person(auth), email: auth.user.email });
      if (isErr(result)) {
        switch (result.error.code) {
          case "slack_not_connected":
            return conflictResponse(c, "slack_not_connected", "Slack is not connected.");
          case "slack_account_not_found":
            return notFoundResponse(
              c,
              "slack_account_not_found",
              "Nobody in this Slack workspace has your email address.",
            );
          case "slack_unavailable":
            return apiErrorResponse(c, 502, "slack_unavailable", "Slack did not take the message.");
        }
      }
      return c.json(answer(result.value, auth), 200);
    })
    .delete("/", async (c) => {
      const { auth } = c.var;
      return c.json(answer(await disconnectSlackDirectMessages(person(auth)), auth), 200);
    });
}
