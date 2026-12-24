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
import { createSlackAdapter } from "@chat-adapter/slack";
import { Chat, type Adapter } from "chat";

import { createChatStateAdapter } from "@/lib/agents/runtime/state";
import {
  findSlackConnectorForOrganization,
  getSlackConnectorTeamId,
} from "@/lib/agents/slack/helpers";
import { SlackNotConnectedError } from "@/lib/agents/slack/slack-not-connected-error";
import { env } from "@/lib/env";

type SlackChat = Chat<{ slack: Adapter<unknown, unknown> }>;

export type SlackOutboundFile = { data: Buffer; filename: string; mimeType?: string };

type SlackPostableMessage = string | { markdown: string; files?: SlackOutboundFile[] };

type SlackOutboundAdapter = {
  getInstallation: (teamId: string) => Promise<{ botToken?: string } | null>;
  postChannelMessage: (channelId: string, message: SlackPostableMessage) => Promise<unknown>;
  postMessage: (threadId: string, message: SlackPostableMessage) => Promise<unknown>;
  withBotToken: <T>(token: string, fn: () => T, options?: { installationId?: string }) => T;
};

let slackChatPromise: Promise<SlackChat> | null = null;

async function getSlackChat(): Promise<SlackChat> {
  if (slackChatPromise) {
    return slackChatPromise;
  }

  slackChatPromise = initializeSlackChat().catch((error: unknown) => {
    slackChatPromise = null;
    throw error;
  });
  return slackChatPromise;
}

async function initializeSlackChat(): Promise<SlackChat> {
  if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET || !env.SLACK_SIGNING_SECRET) {
    throw new Error("missing Slack bot configuration");
  }

  const slackChat = new Chat({
    adapters: {
      slack: createSlackAdapter({
        clientId: env.SLACK_CLIENT_ID,
        clientSecret: env.SLACK_CLIENT_SECRET,
        signingSecret: env.SLACK_SIGNING_SECRET,
        userName: "hyperlocalise",
      }),
    },
    state: createChatStateAdapter(),
    userName: "hyperlocalise",
  });

  await slackChat.initialize();
  return slackChat;
}

function toCanonicalSlackChannelId(channelId: string) {
  return channelId.startsWith("slack:") ? channelId : `slack:${channelId}`;
}

/** The Slack `ts` of a posted message, which is also the id of the thread it starts. */
function readPostedMessageTs(posted: unknown): string | null {
  if (typeof posted !== "object" || posted === null) return null;
  const raw = (posted as { raw?: unknown }).raw;
  if (typeof raw === "object" && raw !== null) {
    const ts = (raw as { ts?: unknown }).ts;
    if (typeof ts === "string" && ts) return ts;
  }
  const id = (posted as { id?: unknown }).id;
  return typeof id === "string" && id ? id : null;
}

export async function postSlackChannelMessage(input: {
  organizationId: string;
  channelId: string;
  text: string;
  /** Post as a reply in the thread this message `ts` started. */
  threadTs?: string;
  /** Uploaded in the same place, ahead of the text. */
  files?: SlackOutboundFile[];
}): Promise<{ ts: string | null }> {
  const connector = await findSlackConnectorForOrganization(input.organizationId);
  const teamId = getSlackConnectorTeamId(connector);
  if (!teamId) {
    throw new SlackNotConnectedError("Slack is not connected for this organization.");
  }

  const chat = await getSlackChat();
  const adapter = chat.getAdapter("slack") as unknown as SlackOutboundAdapter;
  const installation = await adapter.getInstallation(teamId);
  if (!installation?.botToken) {
    throw new SlackNotConnectedError("Slack installation not found for this organization.");
  }

  const channelId = toCanonicalSlackChannelId(input.channelId);
  const threadTs = input.threadTs?.trim();
  const message = {
    markdown: input.text,
    ...(input.files?.length ? { files: input.files } : {}),
  };
  // Chat SDK: bare strings post as plain Slack `text` (no markdown). Use
  // `{ markdown }` so Slack renders via `markdown_text`.
  const posted = await adapter.withBotToken(
    installation.botToken,
    () =>
      threadTs
        ? adapter.postMessage(`${channelId}:${threadTs}`, message)
        : adapter.postChannelMessage(channelId, message),
    { installationId: teamId },
  );
  return { ts: readPostedMessageTs(posted) };
}

/** The bot token of the workspace's Slack connection, or null when Slack is not connected. */
export async function getSlackBotTokenForOrganization(
  organizationId: string,
): Promise<string | null> {
  const connector = await findSlackConnectorForOrganization(organizationId);
  const teamId = getSlackConnectorTeamId(connector);
  if (!teamId) return null;

  const chat = await getSlackChat();
  const adapter = chat.getAdapter("slack") as unknown as SlackOutboundAdapter;
  const installation = await adapter.getInstallation(teamId);
  return installation?.botToken ?? null;
}
