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
import { eq } from "drizzle-orm";

import { hasCapability } from "@/api/auth/policy";
import {
  listOrganizationSlackChannels,
  readOrganizationSlackChannel,
  type SlackChannelsFailure,
} from "@/lib/agents/slack/organization-channels";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { env } from "@/lib/env";
import { listAccessibleGitLabProjects } from "@/lib/gitlab/repository-context";
import {
  connectSlackDirectMessages,
  disconnectSlackDirectMessages,
  getSlackDirectMessages,
  type ConnectSlackError,
  type SlackDirectMessages,
} from "@/lib/notifications/slack-connection";
import { sendWebhookTestEvent } from "@/lib/outbound-webhooks/webhook-endpoints";
import { isErr } from "@/lib/primitives/result/results";
import { asString, fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";
import {
  discoverZendeskHelpCenter,
  getZendeskConnection,
  loadZendeskClient,
} from "@/lib/zendesk/connections";

/** What go-svc's clients show, as they don't know the web app's codes. */
const SLACK_FAILURE_MESSAGES: Record<SlackChannelsFailure["code"], string> = {
  slack_not_connected: "Slack is not connected to this workspace.",
  slack_installation_not_found: "Slack has to be connected again.",
  slack_channel_not_found: "Slack has no channel with this ID that Hyperlocalise can see.",
  slack_reconnect_required: "Slack has to be connected again to list its channels.",
  slack_channel_unavailable: "Slack did not answer. Try again in a moment.",
  slack_channels_unavailable: "Slack did not answer. Try again in a moment.",
};

const slackFailure = ({ status, code }: SlackChannelsFailure) =>
  fail(status, code, SLACK_FAILURE_MESSAGES[code]);

const CONNECT_SLACK_FAILURES = {
  slack_not_connected: [409, SLACK_FAILURE_MESSAGES.slack_not_connected],
  slack_account_not_found: [404, "Nobody in this Slack workspace has your email address."],
  slack_unavailable: [502, "Slack did not take the message."],
} as const satisfies Record<ConnectSlackError["code"], readonly [number, string]>;

/**
 * The parts of go-svc's settings routes that need this app: it holds the key that decrypts webhook
 * signing secrets and saved credentials, takes Autumn's webhooks, and Slack's bot. go-svc has already checked what the member may do, and
 * `organizationId` comes from go-svc, never from the client.
 */
export async function runGoSvcSettingsAction(
  action: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const organizationId = asString(payload.organizationId);
  if (!organizationId) {
    return fail(400, "invalid_request_body", "organization is required");
  }
  switch (action) {
    case "send_webhook_test": {
      const sent = await sendWebhookTestEvent({
        organizationId,
        endpointId: asString(payload.endpointId),
      });
      return isErr(sent)
        ? fail(404, sent.error.code, "Webhook endpoint not found")
        : ok({ webhookDelivery: sent.value });
    }
    case "read_slack_channel": {
      const channel = await readOrganizationSlackChannel({
        organizationId,
        channelId: asString(payload.channelId),
      });
      return isErr(channel) ? slackFailure(channel.error) : ok({ channel: channel.value });
    }
    case "list_slack_channels": {
      const channels = await listOrganizationSlackChannels({ organizationId });
      return isErr(channels) ? slackFailure(channels.error) : ok({ channels: channels.value });
    }
    case "read_slack_direct_messages":
    case "connect_slack_direct_messages":
    case "disconnect_slack_direct_messages":
      return changeSlackDirectMessages(action, organizationId, payload);
    case "list_gitlab_projects": {
      const { projects, error } = await listAccessibleGitLabProjects({
        localOrganizationId: organizationId,
        workosUserId: asString(payload.workosUserId),
      });
      // Signing in to GitLab again is asked for in Integrations; here it means no projects.
      return error && error.code !== "gitlab_pipes_needs_reauthorization"
        ? fail(503, error.code, error.message)
        : ok({ projects });
    }
    case "read_auto_topup_readiness":
      return ok({ ready: Boolean(env.AUTUMN_WEBHOOK_SECRET) });
    case "read_zendesk_help_center": {
      const connection = { organizationId, connectionId: asString(payload.connectionId) };
      if (!(await getZendeskConnection(connection))) {
        return fail(404, "zendesk_connection_not_found", "Zendesk connection not found");
      }
      const { client } = await loadZendeskClient(connection);
      const helpCenter = await discoverZendeskHelpCenter(client);
      return isErr(helpCenter)
        ? fail(400, helpCenter.error.code, helpCenter.error.message)
        : ok({ zendeskHelpCenter: helpCenter.value });
    }
    default:
      return fail(400, "unknown_settings_action", "Unknown settings action");
  }
}

/** Someone's own notifications as Slack direct messages, as `slack-direct-messages.route.ts` does. */
async function changeSlackDirectMessages(
  action:
    | "read_slack_direct_messages"
    | "connect_slack_direct_messages"
    | "disconnect_slack_direct_messages",
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const person = { organizationId, userId: asString(payload.userId) };
  const answer = (slack: SlackDirectMessages) =>
    ok({
      slackDirectMessages: {
        ...slack,
        canConnectWorkspace: hasCapability(
          asString(payload.role) as OrganizationMembershipRole,
          "provider_credentials:write",
        ),
      },
    });
  switch (action) {
    case "read_slack_direct_messages":
      return answer(await getSlackDirectMessages(person));
    case "disconnect_slack_direct_messages":
      return answer(await disconnectSlackDirectMessages(person));
    case "connect_slack_direct_messages": {
      const [user] = await db
        .select({ email: schema.users.email })
        .from(schema.users)
        .where(eq(schema.users.id, person.userId))
        .limit(1);
      if (!user) return fail(404, "user_not_found", "User not found");
      const connected = await connectSlackDirectMessages({ ...person, email: user.email });
      if (isErr(connected)) {
        const { code } = connected.error;
        const [status, message] = CONNECT_SLACK_FAILURES[code];
        return fail(status, code, message);
      }
      return answer(connected.value);
    }
  }
}
