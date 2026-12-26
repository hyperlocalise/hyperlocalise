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

  it("refuses a call without a workspace, and an action it doesn't know", async () => {
    expect(await runGoSvcSettingsAction("list_slack_channels", {})).toMatchObject({ status: 400 });
    expect(await runGoSvcSettingsAction("other", { organizationId: "org" })).toMatchObject({
      body: { error: "unknown_settings_action" },
    });
  });
});
