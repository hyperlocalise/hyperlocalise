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
import { testClient } from "hono/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  resolveApiAuthContextFromSession: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  getSlackBotTokenForOrganization: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: mocks.resolveApiAuthContextFromSession,
}));
vi.mock("@/lib/agents/slack/post-channel-message", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/agents/slack/post-channel-message")>()),
  getSlackBotTokenForOrganization: mocks.getSlackBotTokenForOrganization,
}));

import { createApp } from "@/api/app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { IssueNotificationSlackService } from "@/lib/projects/issue-sheet/issue-notification-slack-service";

const route =
  testClient<AppType>(createApp()).api.orgs[":organizationSlug"]["slack-direct-messages"];
const authFixture = createAuthTestFixture();
const slackService = new IssueNotificationSlackService();

/** What Slack answers to each method, and what it was asked. */
const slack = {
  answers: {} as Record<string, object | Error>,
  calls: [] as { method: string; body: Record<string, string> }[],
};

beforeEach(() => {
  slack.calls = [];
  slack.answers = {
    "users.lookupByEmail": { ok: true, user: { id: "U1" } },
    "chat.postMessage": { ok: true },
  };
  mocks.getSlackBotTokenForOrganization.mockResolvedValue("test-bot-token");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const method = url.replace("https://slack.com/api/", "");
    slack.calls.push({
      method,
      body: Object.fromEntries(init.body as URLSearchParams) as Record<string, string>,
    });
    const answer = slack.answers[method];
    if (answer instanceof Error) throw answer;
    return Response.json(answer);
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await authFixture.cleanup();
});

async function createMember({ teamId = "T1" as string | null } = {}) {
  const identity = authFixture.createWorkosIdentityWithRole("admin");
  const headers = await authFixture.authHeadersFor(identity);
  const { organization, user } = await authFixture.createLocalWorkosIdentity(identity);
  if (teamId) {
    await db.insert(schema.connectors).values({
      organizationId: organization.id,
      kind: "slack",
      enabled: true,
      config: { teamId, teamName: "Acme" },
    });
  }
  const args = [
    { param: { organizationSlug: organization.slug ?? "missing" } },
    { headers },
  ] as const;
  const notify = async (createdAt = new Date()) => {
    const [row] = await db
      .insert(schema.issueNotifications)
      .values({
        organizationId: organization.id,
        recipientUserId: user.id,
        type: "ai_credit_low",
        dedupeKey: crypto.randomUUID(),
        payload: { issueTitle: "AI credit <!channel>" },
        createdAt,
      })
      .returning({ id: schema.issueNotifications.id });
    return row!.id;
  };
  const slackedAt = async (id: string) =>
    (
      await db
        .select({ at: schema.issueNotifications.slackedAt })
        .from(schema.issueNotifications)
        .where(eq(schema.issueNotifications.id, id))
    )[0]!.at;
  return { organization, user, args, notify, slackedAt };
}

const messages = () => slack.calls.filter(({ method }) => method === "chat.postMessage");

describe("connecting", () => {
  it("finds the person by their own email address, says hello and remembers them", async () => {
    const { args, user } = await createMember();
    const before = await (await route.$get(...args)).json();
    expect(before).toEqual({
      slackDirectMessages: {
        available: true,
        connected: false,
        teamName: "Acme",
        canConnectWorkspace: true,
      },
    });

    const response = await route.$post(...args);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ slackDirectMessages: { connected: true } });
    expect(slack.calls[0]).toEqual({
      method: "users.lookupByEmail",
      body: { email: user.email },
    });
    expect(messages()[0]!.body.channel).toBe("U1");

    const after = await (await route.$delete(...args)).json();
    expect(after).toMatchObject({ slackDirectMessages: { available: true, connected: false } });
  });

  it.each([
    [
      "users.lookupByEmail",
      { ok: false, error: "users_not_found" },
      404,
      "slack_account_not_found",
    ],
    ["users.lookupByEmail", { ok: false, error: "missing_scope" }, 502, "slack_unavailable"],
    ["chat.postMessage", { ok: false, error: "messages_tab_disabled" }, 502, "slack_unavailable"],
    ["chat.postMessage", new Error("timeout"), 502, "slack_unavailable"],
  ])("saves nothing when %s answers %o", async (method, answer, status, error) => {
    const { args } = await createMember();
    slack.answers[method] = answer;
    const response = await route.$post(...args);
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error });
    expect(await (await route.$get(...args)).json()).toMatchObject({
      slackDirectMessages: { connected: false },
    });
  });

  it("needs a workspace with Slack", async () => {
    const { args } = await createMember({ teamId: null });
    expect(await (await route.$get(...args)).json()).toMatchObject({
      slackDirectMessages: { available: false, connected: false },
    });
    expect((await route.$post(...args)).status).toBe(409);
    expect(slack.calls).toEqual([]);
  });

  it("ends when an admin connects another Slack workspace", async () => {
    const { args, organization, notify } = await createMember();
    await route.$post(...args);
    await db
      .update(schema.connectors)
      .set({ config: { teamId: "T2" } })
      .where(eq(schema.connectors.organizationId, organization.id));
    expect(await (await route.$get(...args)).json()).toMatchObject({
      slackDirectMessages: { available: true, connected: false },
    });
    slack.calls = [];
    await slackService.scheduleDelivery([await notify()]);
    expect(messages()).toEqual([]);
  });
});

describe("sending", () => {
  async function createConnected() {
    const member = await createMember();
    await route.$post(...member.args);
    slack.calls = [];
    return member;
  }

  it("sends a notification once, with a link and without letting a title mention anyone", async () => {
    const { notify, slackedAt } = await createConnected();
    const id = await notify();
    await Promise.all([slackService.scheduleDelivery([id]), slackService.scheduleDelivery([id])]);
    await slackService.scheduleDelivery([id]);

    expect(messages()).toHaveLength(1);
    const { channel, blocks, text } = messages()[0]!.body;
    expect(channel).toBe("U1");
    expect(text).not.toContain("<");
    const [block, actions] = JSON.parse(blocks!);
    const url = expect.stringContaining(`/inbox/notifications/${id}`);
    expect(block.type).toBe("rich_text");
    expect(block.elements[0].elements).toEqual([
      { type: "text", text: "🟡 " },
      { type: "text", text: "AI credit is low:", style: { bold: true } },
      { type: "text", text: " " },
      { type: "link", text: "AI credit <!channel>", url, style: { bold: true } },
    ]);
    expect(actions.elements).toEqual([expect.objectContaining({ type: "button", url })]);
    expect(await slackedAt(id)).not.toBeNull();
  });

  it("sends nothing from before the connection, nothing read, and nothing of a group that is off", async () => {
    const { notify, user } = await createConnected();
    const old = await notify(new Date(Date.now() - 60 * 60 * 1000));
    const read = await notify();
    await db
      .update(schema.issueNotifications)
      .set({ readAt: new Date() })
      .where(eq(schema.issueNotifications.id, read));
    await slackService.scheduleDelivery([old, read]);

    await db
      .update(schema.userNotificationPreferences)
      .set({ slackOff: ["workspace"] })
      .where(eq(schema.userNotificationPreferences.userId, user.id));
    const off = await notify();
    await slackService.scheduleDelivery([off]);
    expect(messages()).toEqual([]);
  });

  it("tries again what Slack refused, together, and not what it may have sent", async () => {
    const { notify, slackedAt } = await createConnected();
    const ids = [await notify(), await notify()];
    slack.answers["chat.postMessage"] = { ok: false, error: "ratelimited" };
    await slackService.scheduleDelivery(ids);
    expect(await slackedAt(ids[0]!)).toBeNull();

    slack.calls = [];
    slack.answers["chat.postMessage"] = { ok: true };
    await slackService.runSweep();
    expect(messages()).toEqual([]);
    await slackService.runSweep(new Date(Date.now() + 10 * 60 * 1000));
    expect(messages()).toHaveLength(1);
    const [updates, actions] = JSON.parse(messages()[0]!.body.blocks!);
    expect(updates.elements).toHaveLength(2);
    expect(actions.elements[0].url).toMatch(/\/inbox$/);

    const unsure = await notify();
    slack.answers["chat.postMessage"] = new Error("timeout");
    await slackService.scheduleDelivery([unsure]);
    expect(await slackedAt(unsure)).not.toBeNull();
  });
});
