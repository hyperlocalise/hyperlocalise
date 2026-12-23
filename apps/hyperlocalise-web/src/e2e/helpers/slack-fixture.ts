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
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { integrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { slackIntegrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/slack-integration-row.messages";
import { slackConnectChannelPurpose } from "@/lib/agents/slack/connect-channel-name";

import type { EmulatorIdentity } from "./emulator-identity";
import { openIntegrations } from "./pipes-fixture";
import { uiText } from "./ui-text";

/** docker/slack-mock-e2e/server.mjs, published on the host: Slack itself, and the test controls. */
const SLACK_MOCK_URL = process.env.E2E_SLACK_MOCK_URL ?? "http://localhost:4120";
/** Hyperlocalise's own Slack workspace in the mock, where Slack Connect channels are made. */
const HOST_TEAM_ID = "T0HYPERLOCALISE";
/** Where the app sends the browser to install the bot. */
const AUTHORIZE_URL = "https://slack.com/oauth/v2/authorize";
const UI_TIMEOUT = 30_000;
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
};

/** A channel in Hyperlocalise's own Slack workspace, with the people invited to share it. */
export type SlackConnectChannel = {
  id: string;
  name: string;
  isPrivate: boolean;
  purpose: string;
  members: string[];
  connectInvites: { id: string; email: string; externalLimited: boolean }[];
};

/** Makes a Slack workspace. Everyone is in every channel, and the app is not installed. */
export async function createSlackWorkspace(input: {
  name: string;
  people: { name: string; email: string }[];
  channels: string[];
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

/** Slack's row on the Integrations page, with the button that connects it and the one that opens it. */
export function slackRow(page: Page) {
  const row = page
    .getByTestId("integration-row")
    .filter({ has: page.getByText(uiText(slackIntegrationRowMessages.name), { exact: true }) });
  return {
    row,
    connect: row.getByRole("button", { name: uiText(integrationRowMessages.connect) }),
    manage: row.getByRole("button", { name: uiText(integrationRowMessages.manage) }),
  };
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
 * Posts as this person, and returns the message's `ts`, which is also the id of its thread. With
 * `threadTs`, the message is a reply in that thread.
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
    ...(threadTs ? { thread_ts: threadTs } : {}),
  });
  return ts;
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
