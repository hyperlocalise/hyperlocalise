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

import { getSlackBot } from "@/lib/agents/slack/bot";
import { fromCanonicalSlackChannelId } from "@/lib/agents/slack/channel-query";
import { getSlackBotTokenForOrganization } from "@/lib/agents/slack/post-channel-message";
import {
  listSlackChannels,
  verifySlackChannel,
  type SlackChannelListItem,
  type SlackChannelSearchError,
} from "@/lib/agents/slack/search-channels";
import { db, schema } from "@/lib/database/client";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { err, fromThrowableAsync, isErr, ok, type Result } from "@/lib/primitives/result/results";

const logger = createLogger("slack-channels");

type SlackInstallation = { botToken: string };

/** Why a workspace's Slack channels could not be read, with the status the API answers. */
export type SlackChannelsFailure =
  | { status: 404; code: "slack_not_connected" }
  | { status: 404; code: "slack_installation_not_found" }
  | { status: 404; code: "slack_channel_not_found" }
  | { status: 409; code: "slack_reconnect_required" }
  | { status: 502; code: "slack_channel_unavailable" }
  | { status: 502; code: "slack_channels_unavailable" };

function searchErrorLogFields(error: SlackChannelSearchError) {
  switch (error.code) {
    case "slack_rate_limited":
      return {};
    case "slack_api_error":
      return { slackError: error.slackError };
    case "slack_http_error":
      return { status: error.status };
    case "bot_unavailable":
      return { err: serializeErrorForLog(error.cause) };
  }
}

async function getEnabledSlackTeamId(organizationId: string): Promise<string | null> {
  const [connector] = await db
    .select({ enabled: schema.connectors.enabled, config: schema.connectors.config })
    .from(schema.connectors)
    .where(
      and(
        eq(schema.connectors.organizationId, organizationId),
        eq(schema.connectors.kind, "slack"),
      ),
    )
    .limit(1);
  const { teamId } = (connector?.config ?? {}) as { teamId?: string };
  return connector?.enabled && teamId ? teamId : null;
}

/** One channel by its ID, or why Slack did not give it. */
export async function readOrganizationSlackChannel(input: {
  organizationId: string;
  channelId: string;
  signal?: AbortSignal;
}): Promise<Result<SlackChannelListItem, SlackChannelsFailure>> {
  const { organizationId } = input;
  const teamId = await getEnabledSlackTeamId(organizationId);
  if (!teamId) {
    return err({ status: 404, code: "slack_not_connected" });
  }

  const installation = await fromThrowableAsync(
    (async () => {
      const bot = await getSlackBot();
      await bot.initialize();
      const adapter = bot.getAdapter("slack") as {
        getInstallation: (teamId: string) => Promise<SlackInstallation | null>;
      };
      return adapter.getInstallation(teamId);
    })(),
  );
  if (!isErr(installation) && !installation.value?.botToken) {
    return err({ status: 404, code: "slack_installation_not_found" });
  }

  const channel: Result<SlackChannelListItem | null, SlackChannelSearchError> = isErr(installation)
    ? err({ code: "bot_unavailable", cause: installation.error })
    : await verifySlackChannel({
        botToken: installation.value!.botToken,
        channelId: input.channelId,
        signal: input.signal,
      });
  if (isErr(channel)) {
    logger.error(
      {
        ...searchErrorLogFields(channel.error),
        organizationId,
        teamId,
        errorCode: channel.error.code,
      },
      "slack channel verify failed",
    );
    return err({ status: 502, code: "slack_channel_unavailable" });
  }
  return channel.value ? ok(channel.value) : err({ status: 404, code: "slack_channel_not_found" });
}

/** The channels a message can go to, by name. */
export async function listOrganizationSlackChannels(input: {
  organizationId: string;
  signal?: AbortSignal;
}): Promise<Result<{ id: string; name: string; isPrivate: boolean }[], SlackChannelsFailure>> {
  const { organizationId } = input;
  const token = await fromThrowableAsync(getSlackBotTokenForOrganization(organizationId));
  if (isErr(token)) {
    logger.error(
      { organizationId, err: serializeErrorForLog(token.error) },
      "slack bot unavailable for channel list",
    );
    return err({ status: 502, code: "slack_channels_unavailable" });
  }
  if (!token.value) {
    return err({ status: 404, code: "slack_not_connected" });
  }

  const channels = await listSlackChannels({ botToken: token.value, signal: input.signal });
  if (isErr(channels)) {
    const { error } = channels;
    logger.error(
      { ...searchErrorLogFields(error), organizationId, errorCode: error.code },
      "slack channel list failed",
    );
    // A connection made before the bot asked to read channels must be connected again.
    return error.code === "slack_api_error" && error.slackError === "missing_scope"
      ? err({ status: 409, code: "slack_reconnect_required" })
      : err({ status: 502, code: "slack_channels_unavailable" });
  }
  return ok(
    channels.value.map((channel) => ({
      // The id a step's Channel setting holds, without the `slack:` prefix.
      id: fromCanonicalSlackChannelId(channel.id),
      name: channel.name,
      isPrivate: channel.private,
    })),
  );
}
