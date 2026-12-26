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
import {
  listOrganizationSlackChannels,
  readOrganizationSlackChannel,
  type SlackChannelsFailure,
} from "@/lib/agents/slack/organization-channels";
import { listAccessibleGitLabProjects } from "@/lib/gitlab/repository-context";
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

/**
 * The parts of go-svc's settings routes that need this app: it holds the key that decrypts webhook
 * signing secrets and saved credentials, and Slack's bot. go-svc has already checked what the member may do, and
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
