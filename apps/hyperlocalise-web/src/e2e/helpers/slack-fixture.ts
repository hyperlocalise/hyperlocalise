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

import { createHmac, randomUUID } from "node:crypto";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { slackIntegrationRowMessages } from "@/packages/integrations/connecting-conversations/slack-integration-row.messages";
import { slackConnectChannelPurpose } from "@/lib/agents/slack/connect-channel-name";

import { e2eUrl } from "../constants";
import { waitForDone } from "./done-mark";
import type { EmulatorIdentity } from "./emulator-identity";
import { openIntegrations, serviceRow } from "./pipes-fixture";
import { uiText } from "./ui-text";

/** docker/slack-mock-e2e/server.mjs, published on the host: Slack itself, and the test controls. */
const SLACK_MOCK_URL = process.env.E2E_SLACK_MOCK_URL ?? "http://localhost:4120";
/** Hyperlocalise's own Slack workspace in the mock, where Slack Connect channels are made. */
const HOST_TEAM_ID = "T0HYPERLOCALISE";
/** Where the app sends the browser to install the bot. */
const AUTHORIZE_URL = "https://slack.com/oauth/v2/authorize";
const UI_TIMEOUT = 30_000;
/** Slack's address, in the links that the mock gives out. */
const SLACK_URL = "https://slack.com";
/** SLACK_SIGNING_SECRET in docker-compose.e2e.yml. */
const SIGNING_SECRET = "e2e-slack-signing-secret";
/** The bot answers after it has acknowledged the event. */
const BOT_REPLY = { timeout: 60_000, interval: 500 };

/** A person in a Slack workspace. `token` acts as them. */
export type SlackPerson = { id: string; email: string; token: string };

export type SlackWorkspace = {
  teamId: string;
  name: string;
  botUserId: string;
  people: SlackPerson[];
  channels: { id: string; name: string }[];
};

export type SlackMessage = {
  user: string;
  text: string;
  ts: string;
  reactions?: { name: string; users: string[] }[];
  files?: { name: string; url_private: string }[];
  /** Rich text, such as the updates that the app sends to one person. */
  blocks?: unknown[];
};

/** A file that a person adds to a message. */
export type SlackUpload = { name: string; content: string | Uint8Array };

/** A channel in Hyperlocalise's own Slack workspace, with the people invited to share it. */
export type SlackConnectChannel = {
  id: string;
  name: string;
  isPrivate: boolean;
  purpose: string;
  members: string[];
  connectInvites: { id: string; email: string; externalLimited: boolean }[];
};

/**
 * Makes a Slack workspace. Everyone is in every channel, and the app is not installed. With an
 * `outsider`, someone from another Slack workspace, the channels are shared through Slack Connect.
 */
export async function createSlackWorkspace(input: {
  name: string;
  people: { name: string; email: string; outsider?: boolean }[];
  channels: (string | { name: string; isPrivate: boolean })[];
}): Promise<SlackWorkspace> {
  const response = await fetch(new URL("/_e2e/workspaces", SLACK_MOCK_URL), {
    method: "POST",
    body: JSON.stringify(input),
  });
  expect(response.status).toBe(201);
  return { ...((await response.json()) as Omit<SlackWorkspace, "name">), name: input.name };
}

/** Calls a Slack method as this person. */
async function callSlack<T>(person: SlackPerson, method: string, body: Record<string, unknown>) {
  const response = await fetch(new URL(`/api/${method}`, SLACK_MOCK_URL), {
    method: "POST",
    headers: { Authorization: `Bearer ${person.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = (await response.json()) as T & { ok: boolean };
  expect(result, method).toMatchObject({ ok: true });
  return result;
}

/** Slack on the Integrations page, see `serviceRow`. */
export function slackRow(page: Page) {
  return serviceRow(page, uiText(slackIntegrationRowMessages.name));
}

/**
 * Connects a Slack workspace on the Integrations page, as this person in Slack. The browser is
 * outside the stack, where slack.com is the real site, so the sign-in page is sent to the mock.
 */
export async function connectSlack(
  page: Page,
  identity: EmulatorIdentity,
  workspace: SlackWorkspace,
  person: SlackPerson,
) {
  const isAuthorizePage = (url: URL) => url.href.startsWith(`${AUTHORIZE_URL}?`);
  await page.route(isAuthorizePage, (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    // A person picks the workspace on Slack's own page. This is Slack's parameter for it.
    searchParams.set("team", workspace.teamId);
    const location = new URL(`${pathname}?${searchParams}`, SLACK_MOCK_URL).toString();
    return route.fulfill({ status: 302, headers: { location } });
  });
  try {
    await openIntegrations(page, identity);
    await slackRow(page).connect.click({ timeout: UI_TIMEOUT });
    // The emulator's own page, which has a button for each person.
    await page.getByRole("button", { name: person.email }).click({ timeout: UI_TIMEOUT });
    await slackRow(page).manage.waitFor({ state: "visible", timeout: UI_TIMEOUT });
  } finally {
    await page.unroute(isAuthorizePage);
  }
}

/** Turns the bot off with the switch on the Integrations page, which `connectSlack` left open. */
export async function disableSlack(page: Page) {
  await slackRow(page)
    .settings.getByRole("switch", {
      name: uiText(slackIntegrationRowMessages.enableSlackAgentAriaLabel),
    })
    .click({ timeout: UI_TIMEOUT });
  await waitForDone(page, doneMarkMessages.saved);
}

/** Adds the bot to a channel, as `/invite` does. It hears only the channels it is in. */
export async function inviteSlackBot(
  workspace: SlackWorkspace,
  person: SlackPerson,
  channelId: string,
) {
  await callSlack(person, "conversations.invite", {
    channel: channelId,
    users: workspace.botUserId,
  });
}

/**
 * Posts as this person, and returns the message's `ts`, which is also the id of its thread.
 * `threadTs` posts it in a thread.
 */
export async function postSlackMessage(
  person: SlackPerson,
  channelId: string,
  text: string,
  threadTs?: string,
) {
  const { ts } = await callSlack<{ ts: string }>(person, "chat.postMessage", {
    channel: channelId,
    text,
    thread_ts: threadTs,
  });
  return ts;
}

/** The messages in a channel, oldest first, without the replies in threads. */
export async function readSlackChannel(person: SlackPerson, channelId: string) {
  const { messages } = await callSlack<{ messages: SlackMessage[] }>(
    person,
    "conversations.history",
    { channel: channelId },
  );
  return messages.toReversed();
}

/** The direct messages of this person, oldest first. They see no one else's. */
export async function readSlackDirectMessages(person: SlackPerson) {
  const { channels } = await callSlack<{ channels: { id: string }[] }>(
    person,
    "conversations.list",
    { types: "im" },
  );
  const messages: SlackMessage[] = [];
  for (const { id } of channels) messages.push(...(await readSlackChannel(person, id)));
  return messages.toSorted((a, b) => Number(a.ts) - Number(b.ts));
}

/** Posts files with a message as this person, as Slack's apps do, and returns its `ts`. */
export async function postSlackFiles(
  person: SlackPerson,
  channelId: string,
  text: string,
  uploads: SlackUpload[],
) {
  const files: { id: string }[] = [];
  for (const { name, content } of uploads) {
    const bytes = Buffer.from(content);
    const upload = await callSlack<{ upload_url: string; file_id: string }>(
      person,
      "files.getUploadURLExternal",
      { filename: name, length: bytes.byteLength },
    );
    const response = await fetch(onHost(upload.upload_url), { method: "POST", body: bytes });
    expect(response.status, name).toBe(200);
    files.push({ id: upload.file_id });
  }
  await callSlack(person, "files.completeUploadExternal", {
    channel_id: channelId,
    initial_comment: text,
    files,
  });
  const { messages } = await callSlack<{ messages: SlackMessage[] }>(
    person,
    "conversations.history",
    { channel: channelId },
  );
  const posted = messages.find((message) => message.text === text);
  expect(posted, text).toBeDefined();
  return posted!.ts;
}

/** Slack's own links, sent to the mock. */
const onHost = (url: string) => url.replace(SLACK_URL, SLACK_MOCK_URL);

/** The files in these messages, by name, as this person downloads them. */
export async function readSlackFiles(person: SlackPerson, messages: readonly SlackMessage[]) {
  const files = messages.flatMap((message) => message.files ?? []);
  const entries = files.map(async ({ name, url_private }) => {
    const response = await fetch(onHost(url_private), {
      headers: { Authorization: `Bearer ${person.token}` },
    });
    expect(response.status, name).toBe(200);
    return [name, Buffer.from(await response.arrayBuffer())] as const;
  });
  return new Map(await Promise.all(entries));
}

/** Slack is busy for the app's next messages, which it has to send again. */
export async function makeSlackBusy(workspace: SlackWorkspace, messages: number) {
  const response = await fetch(
    new URL(`/_e2e/workspaces/${workspace.teamId}/busy`, SLACK_MOCK_URL),
    { method: "POST", body: JSON.stringify({ messages }) },
  );
  expect(response.status).toBe(200);
}

/** How many of the app's next messages Slack still turns away. */
export async function slackMessagesToRefuse(workspace: SlackWorkspace) {
  const response = await fetch(
    new URL(`/_e2e/workspaces/${workspace.teamId}/busy`, SLACK_MOCK_URL),
  );
  return ((await response.json()) as { busy: number }).busy;
}

/**
 * Tells the app about a message, as Slack does when it got no answer the first time. `secret` is
 * the one it signs with, and only Slack knows the right one. Returns the app's status.
 */
export async function sendSlackEvent(
  workspace: SlackWorkspace,
  event: {
    type: "message" | "app_mention";
    user: string;
    channel: string;
    text: string;
    ts: string;
  },
  secret = SIGNING_SECRET,
) {
  const body = JSON.stringify({
    type: "event_callback",
    team_id: workspace.teamId,
    event_id: `Ev${randomUUID()}`,
    event,
  });
  const timestamp = String(Math.floor(Date.now() / 1_000));
  const signature = createHmac("sha256", secret).update(`v0:${timestamp}:${body}`).digest("hex");
  const response = await fetch(e2eUrl("/api/webhooks/slack"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Slack-Request-Timestamp": timestamp,
      "X-Slack-Signature": `v0=${signature}`,
      "X-Slack-Retry-Num": "1",
      "X-Slack-Retry-Reason": "http_timeout",
    },
    body,
  });
  return response.status;
}

/** The replies in a message's thread, oldest first. */
export async function readSlackReplies(person: SlackPerson, channelId: string, threadTs: string) {
  const { messages } = await callSlack<{ messages: SlackMessage[] }>(
    person,
    "conversations.replies",
    { channel: channelId, ts: threadTs },
  );
  return messages.filter(({ ts }) => ts !== threadTs);
}

/** Waits until a thread has this many replies, and returns them. */
export async function waitForSlackReplies(
  person: SlackPerson,
  channelId: string,
  threadTs: string,
  count: number,
) {
  return vi.waitFor(async () => {
    const replies = await readSlackReplies(person, channelId, threadTs);
    expect(replies).toHaveLength(count);
    return replies;
  }, BOT_REPLY);
}

/** Waits until this reply in a thread has reactions, and returns them. */
export async function waitForSlackReactions(
  person: SlackPerson,
  channelId: string,
  threadTs: string,
  replyTs: string,
) {
  return vi.waitFor(async () => {
    const replies = await readSlackReplies(person, channelId, threadTs);
    const reactions = replies.find(({ ts }) => ts === replyTs)?.reactions ?? [];
    expect(reactions).not.toEqual([]);
    return reactions;
  }, BOT_REPLY);
}

/** The Slack Connect channels made for this Hyperlocalise workspace. */
export async function readSlackConnectChannels(
  organizationId: string,
): Promise<SlackConnectChannel[]> {
  const response = await fetch(
    new URL(`/_e2e/workspaces/${HOST_TEAM_ID}/channels`, SLACK_MOCK_URL),
  );
  expect(response.status).toBe(200);
  const { channels } = (await response.json()) as { channels: SlackConnectChannel[] };
  return channels.filter(({ purpose }) => purpose === slackConnectChannelPurpose(organizationId));
}
