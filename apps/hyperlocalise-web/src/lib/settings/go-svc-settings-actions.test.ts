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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { env } from "@/lib/env";
import { err, ok } from "@/lib/primitives/result/results";

import { runGoSvcSettingsAction } from "./go-svc-settings-actions";

const mocks = vi.hoisted(() => ({
  sendWebhookTestEvent: vi.fn(),
  listOrganizationSlackChannels: vi.fn(),
  readOrganizationSlackChannel: vi.fn(),
  listAccessibleGitLabProjects: vi.fn(),
  getZendeskConnection: vi.fn(),
  loadZendeskClient: vi.fn(),
  discoverZendeskHelpCenter: vi.fn(),
  getSlackDirectMessages: vi.fn(),
  connectSlackDirectMessages: vi.fn(),
  disconnectSlackDirectMessages: vi.fn(),
  findUsers: vi.fn(),
}));

vi.mock("@/lib/database/client", () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: mocks.findUsers }) }) }) },
  schema: { users: { id: "id", email: "email" } },
}));
vi.mock("@/lib/notifications/slack-connection", () => ({
  getSlackDirectMessages: mocks.getSlackDirectMessages,
  connectSlackDirectMessages: mocks.connectSlackDirectMessages,
  disconnectSlackDirectMessages: mocks.disconnectSlackDirectMessages,
}));

vi.mock("@/lib/outbound-webhooks/webhook-endpoints", () => ({
  sendWebhookTestEvent: mocks.sendWebhookTestEvent,
}));
vi.mock("@/lib/agents/slack/organization-channels", () => ({
  listOrganizationSlackChannels: mocks.listOrganizationSlackChannels,
  readOrganizationSlackChannel: mocks.readOrganizationSlackChannel,
}));

vi.mock("@/lib/gitlab/repository-context", () => ({
  listAccessibleGitLabProjects: mocks.listAccessibleGitLabProjects,
}));
vi.mock("@/lib/zendesk/connections", () => ({
  getZendeskConnection: mocks.getZendeskConnection,
  loadZendeskClient: mocks.loadZendeskClient,
  discoverZendeskHelpCenter: mocks.discoverZendeskHelpCenter,
}));

describe("runGoSvcSettingsAction", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sends a webhook test and answers with its delivery, also when the endpoint refused it", async () => {
    const delivery = { id: "delivery_1", status: "failed", lastResponseStatus: 500 };
    mocks.sendWebhookTestEvent.mockResolvedValue(ok(delivery));
    const payload = { organizationId: "org", endpointId: "endpoint_1" };
    expect(await runGoSvcSettingsAction("send_webhook_test", payload)).toEqual({
      status: 200,
      body: { result: { webhookDelivery: delivery } },
    });
    expect(mocks.sendWebhookTestEvent).toHaveBeenCalledWith(payload);

    mocks.sendWebhookTestEvent.mockResolvedValue(err({ code: "webhook_endpoint_not_found" }));
    expect(await runGoSvcSettingsAction("send_webhook_test", payload)).toMatchObject({
      status: 404,
      body: { error: "webhook_endpoint_not_found" },
    });
  });

  it.each([
    ["whsec_test", true],
    [undefined, false],
  ])("says whether auto top-up can be turned on with the secret %s", async (secret, ready) => {
    const original = env.AUTUMN_WEBHOOK_SECRET;
    Object.assign(env, { AUTUMN_WEBHOOK_SECRET: secret });
    try {
      expect(
        await runGoSvcSettingsAction("read_auto_topup_readiness", { organizationId: "org" }),
      ).toEqual({ status: 200, body: { result: { ready } } });
    } finally {
      Object.assign(env, { AUTUMN_WEBHOOK_SECRET: original });
    }
  });

  it("reads one Slack channel, and says why it can't", async () => {
    const channel = { id: "slack:C1", name: "releases", private: false };
    mocks.readOrganizationSlackChannel.mockResolvedValue(ok(channel));
    const payload = { organizationId: "org", channelId: "C1" };
    expect(await runGoSvcSettingsAction("read_slack_channel", payload)).toEqual({
      status: 200,
      body: { result: { channel } },
    });

    mocks.readOrganizationSlackChannel.mockResolvedValue(
      err({ status: 404, code: "slack_channel_not_found" }),
    );
    expect(await runGoSvcSettingsAction("read_slack_channel", payload)).toMatchObject({
      status: 404,
      body: { error: "slack_channel_not_found", message: expect.stringContaining("no channel") },
    });
  });

  it("lists the Slack channels", async () => {
    const channels = [{ id: "C1", name: "releases", isPrivate: false }];
    mocks.listOrganizationSlackChannels.mockResolvedValue(ok(channels));
    expect(await runGoSvcSettingsAction("list_slack_channels", { organizationId: "org" })).toEqual({
      status: 200,
      body: { result: { channels } },
    });
  });

  it("lists GitLab projects, and says when GitLab doesn't answer", async () => {
    const projects = [{ id: 1, pathWithNamespace: "acme/web" }];
    mocks.listAccessibleGitLabProjects.mockResolvedValue({ projects, error: null });
    const payload = { organizationId: "org", workosUserId: "user_1" };
    expect(await runGoSvcSettingsAction("list_gitlab_projects", payload)).toEqual({
      status: 200,
      body: { result: { projects } },
    });
    expect(mocks.listAccessibleGitLabProjects).toHaveBeenCalledWith({
      localOrganizationId: "org",
      workosUserId: "user_1",
    });

    const refuse = (code: string) =>
      mocks.listAccessibleGitLabProjects.mockResolvedValue({
        projects: [],
        error: { code, message: "GitLab did not answer." },
      });
    refuse("gitlab_pipes_needs_reauthorization");
    expect(await runGoSvcSettingsAction("list_gitlab_projects", payload)).toMatchObject({
      body: { result: { projects: [] } },
    });
    refuse("gitlab_request_failed");
    expect(await runGoSvcSettingsAction("list_gitlab_projects", payload)).toMatchObject({
      status: 503,
      body: { error: "gitlab_request_failed" },
    });
  });

  it("reads a Zendesk help center of the workspace only", async () => {
    const payload = { organizationId: "org", connectionId: "connection_1" };
    mocks.getZendeskConnection.mockResolvedValue(null);
    expect(await runGoSvcSettingsAction("read_zendesk_help_center", payload)).toMatchObject({
      status: 404,
    });
    expect(mocks.loadZendeskClient).not.toHaveBeenCalled();

    const helpCenter = { sections: [{ id: "1", name: "Billing", categoryName: null }] };
    mocks.getZendeskConnection.mockResolvedValue({ id: "connection_1" });
    mocks.loadZendeskClient.mockResolvedValue({ client: {} });
    mocks.discoverZendeskHelpCenter.mockResolvedValue(ok(helpCenter));
    expect(await runGoSvcSettingsAction("read_zendesk_help_center", payload)).toEqual({
      status: 200,
      body: { result: { zendeskHelpCenter: helpCenter } },
    });
    expect(mocks.getZendeskConnection).toHaveBeenCalledWith(payload);
  });

  describe("someone's own Slack messages", () => {
    const person = { organizationId: "org", userId: "user" };
    const slack = { available: true, connected: false, teamName: "Acme" };

    it("reads and disconnects them, and says who may connect the workspace", async () => {
      mocks.getSlackDirectMessages.mockResolvedValue(slack);
      mocks.disconnectSlackDirectMessages.mockResolvedValue(slack);
      for (const [action, called] of [
        ["read_slack_direct_messages", mocks.getSlackDirectMessages],
        ["disconnect_slack_direct_messages", mocks.disconnectSlackDirectMessages],
      ] as const) {
        for (const [role, canConnectWorkspace] of [
          ["admin", true],
          ["translator", false],
        ] as const) {
          expect(await runGoSvcSettingsAction(action, { ...person, role })).toEqual({
            status: 200,
            body: { result: { slackDirectMessages: { ...slack, canConnectWorkspace } } },
          });
        }
        expect(called).toHaveBeenCalledWith(person);
      }
    });

    it("connects them by the email address on record, not one from the request", async () => {
      mocks.findUsers.mockResolvedValue([{ email: "ana@example.com" }]);
      mocks.connectSlackDirectMessages.mockResolvedValue(ok({ ...slack, connected: true }));
      const payload = { ...person, role: "translator", email: "other@example.com" };
      expect(await runGoSvcSettingsAction("connect_slack_direct_messages", payload)).toMatchObject({
        status: 200,
        body: { result: { slackDirectMessages: { connected: true, canConnectWorkspace: false } } },
      });
      expect(mocks.connectSlackDirectMessages).toHaveBeenCalledWith({
        ...person,
        email: "ana@example.com",
      });
    });

    it.each([
      ["slack_not_connected", 409],
      ["slack_account_not_found", 404],
      ["slack_unavailable", 502],
    ])("answers %s with %i", async (code, status) => {
      mocks.findUsers.mockResolvedValue([{ email: "ana@example.com" }]);
      mocks.connectSlackDirectMessages.mockResolvedValue(err({ code }));
      expect(
        await runGoSvcSettingsAction("connect_slack_direct_messages", { ...person, role: "admin" }),
      ).toMatchObject({ status, body: { error: code } });
    });

    it("refuses someone who has no account", async () => {
      mocks.findUsers.mockResolvedValue([]);
      expect(await runGoSvcSettingsAction("connect_slack_direct_messages", person)).toMatchObject({
        status: 404,
      });
      expect(mocks.connectSlackDirectMessages).not.toHaveBeenCalled();
    });
  });

  it("refuses a call without a workspace, and an action it doesn't know", async () => {
    expect(await runGoSvcSettingsAction("list_slack_channels", {})).toMatchObject({ status: 400 });
    expect(await runGoSvcSettingsAction("other", { organizationId: "org" })).toMatchObject({
      body: { error: "unknown_settings_action" },
    });
  });
});
