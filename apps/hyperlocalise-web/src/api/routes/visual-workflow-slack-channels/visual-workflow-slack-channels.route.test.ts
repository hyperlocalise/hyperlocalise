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
import "dotenv/config";

import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const {
  getSlackBotTokenForOrganizationMock,
  isAutumnBooleanFeatureEnabledMock,
  listSlackChannelsMock,
  resolveApiAuthContextFromSessionMock,
} = vi.hoisted(() => ({
  getSlackBotTokenForOrganizationMock: vi.fn(),
  isAutumnBooleanFeatureEnabledMock: vi.fn(async () => true),
  listSlackChannelsMock: vi.fn(),
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("@/lib/billing/autumn-boolean-feature-access", () => ({
  isAutumnBooleanFeatureEnabled: isAutumnBooleanFeatureEnabledMock,
}));

vi.mock("@/lib/agents/slack/post-channel-message", () => ({
  getSlackBotTokenForOrganization: getSlackBotTokenForOrganizationMock,
  postSlackChannelMessage: vi.fn(),
}));

vi.mock("@/lib/agents/slack/search-channels", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/agents/slack/search-channels")>();
  return { ...actual, listSlackChannels: listSlackChannelsMock };
});

import { createApp } from "@/api/app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { AppType } from "@/api/typed-app";
import { db } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";

const client = testClient<AppType>(createApp());
const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  isAutumnBooleanFeatureEnabledMock.mockResolvedValue(true);
  await fixture.cleanup();
});

async function request(role: Parameters<typeof fixture.createWorkosIdentityWithRole>[0] = "admin") {
  const identity = fixture.createWorkosIdentityWithRole(role);
  const headers = await fixture.authHeadersFor(identity);
  return client.api.orgs[":organizationSlug"]["visual-workflow-slack-channels"].$get(
    { param: { organizationSlug: identity.organization.slug ?? "missing-slug" } },
    { headers },
  );
}

describe("visual workflow Slack channels route", () => {
  it("lists the channels the workspace's Slack connection can see", async () => {
    getSlackBotTokenForOrganizationMock.mockResolvedValue("xoxb-token");
    listSlackChannelsMock.mockResolvedValue(
      ok([
        { id: "slack:G01", name: "l10n-private", private: true },
        { id: "slack:C02", name: "releases", private: false },
      ]),
    );

    const response = await request();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      channels: [
        { id: "G01", name: "l10n-private", isPrivate: true },
        { id: "C02", name: "releases", isPrivate: false },
      ],
    });
    expect(listSlackChannelsMock).toHaveBeenCalledWith(
      expect.objectContaining({ botToken: "xoxb-token" }),
    );
  });

  it("answers 404 when Slack is not connected", async () => {
    getSlackBotTokenForOrganizationMock.mockResolvedValue(null);

    const response = await request();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "slack_not_connected" });
    expect(listSlackChannelsMock).not.toHaveBeenCalled();
  });

  it("asks for a reconnect when the connection may not read channels", async () => {
    getSlackBotTokenForOrganizationMock.mockResolvedValue("xoxb-token");
    listSlackChannelsMock.mockResolvedValue(
      err({ code: "slack_api_error", slackError: "missing_scope" }),
    );

    const response = await request();

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: "slack_reconnect_required" });
  });

  it("answers 502 when Slack cannot be reached", async () => {
    getSlackBotTokenForOrganizationMock.mockRejectedValue(new Error("bot down"));

    const response = await request();

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ error: "slack_channels_unavailable" });
  });

  it("refuses a member who cannot run automations", async () => {
    const response = await request("member");

    expect(response.status).toBe(403);
    expect(getSlackBotTokenForOrganizationMock).not.toHaveBeenCalled();
  });
});
