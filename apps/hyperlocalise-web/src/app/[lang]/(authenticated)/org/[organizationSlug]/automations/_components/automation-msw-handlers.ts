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
import { delay, http, HttpResponse } from "msw";

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";

import type { WorkspaceAutomationRunRecord } from "@/lib/agents/workspace-automation-types";

import {
  automationEditorContentfulConnectionsFixture,
  automationEditorCrowdinProjectsFixture,
  automationEditorNativeProjectsFixture,
  automationEditorRepositoriesFixture,
  automationEditorSlackChannelsFixture,
} from "./automation-editor.fixture";
import {
  intercomCollectionSummariesFixture,
  intercomHelpCenterSummariesFixture,
} from "./intercom-api.fixture";

const automationEditorMembersFixture = [
  {
    userId: "user_001",
    workosUserId: "user_ada",
    email: "ada@example.com",
    firstName: "Ada",
    lastName: "Lovelace",
    displayName: "Ada Lovelace",
    avatarUrl: null,
    role: "admin",
    isCurrentUser: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    status: "active",
  },
  {
    userId: "user_002",
    workosUserId: "user_grace",
    email: "grace@example.com",
    firstName: "Grace",
    lastName: "Hopper",
    displayName: "Grace Hopper",
    avatarUrl: null,
    role: "localization_manager",
    isCurrentUser: false,
    createdAt: "2026-01-02T00:00:00.000Z",
    status: "active",
  },
];

export const automationEditorMswHandlers = [
  http.get("*/v1/orgs/:organizationSlug/projects", () =>
    HttpResponse.json({ projects: automationEditorNativeProjectsFixture }),
  ),
  http.get("*/v1/orgs/:organizationSlug/members", () =>
    HttpResponse.json({ members: automationEditorMembersFixture }),
  ),
  http.get("/api/orgs/:organizationSlug/tms-provider/connection", () =>
    HttpResponse.json({
      connection: {
        providerKind: "crowdin",
        displayName: "Crowdin",
        validationStatus: "valid",
        validationMessage: null,
      },
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/tms/projects", () =>
    HttpResponse.json({ projects: automationEditorCrowdinProjectsFixture }),
  ),
  http.get("/api/orgs/:organizationSlug/github-installation", () =>
    HttpResponse.json({
      installation: {
        githubInstallationId: "12345678",
      },
    }),
  ),
  http.get("/api/orgs/:organizationSlug/github-installation/repositories", () =>
    HttpResponse.json({ repositories: automationEditorRepositoriesFixture }),
  ),
  http.get("/api/orgs/:organizationSlug/agent-slack", () =>
    HttpResponse.json({
      slackAgent: {
        enabled: true,
        teamId: "T01234567",
        teamName: "Acme",
      },
    }),
  ),
  http.get("/api/orgs/:organizationSlug/agent-slack/channels/verify", ({ request }) => {
    const url = new URL(request.url);
    const channelId = url.searchParams.get("channelId");
    const channel = automationEditorSlackChannelsFixture.find(
      (entry) => entry.id === `slack:${channelId}` || entry.id === channelId,
    );
    if (!channel) {
      return HttpResponse.json({ error: "slack_channel_not_found" }, { status: 404 });
    }
    return HttpResponse.json({ channel });
  }),
  http.get("/api/orgs/:organizationSlug/visual-workflow-slack-channels", () =>
    HttpResponse.json({
      channels: automationEditorSlackChannelsFixture.map(({ id, name, private: isPrivate }) => ({
        id,
        name,
        isPrivate,
      })),
    }),
  ),
  http.get("/api/orgs/:organizationSlug/contentful-connections", () =>
    HttpResponse.json({ contentfulConnections: automationEditorContentfulConnectionsFixture }),
  ),
  http.get("/api/orgs/:organizationSlug/gitlab/connection", () =>
    HttpResponse.json({ gitlabConnection: null }),
  ),
  http.get("/api/orgs/:organizationSlug/gitlab/projects", () =>
    HttpResponse.json({
      projects: [
        {
          id: 11,
          name: "web",
          pathWithNamespace: "acme/platform/web",
          defaultBranch: "main",
          httpUrlToRepo: "https://gitlab.com/acme/platform/web.git",
          archived: false,
        },
      ],
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/bitbucket/repositories", () =>
    HttpResponse.json({
      connected: true,
      repositories: [
        { uuid: "{repository-web}", fullName: "acme/web", mainBranch: "main" },
        { uuid: "{repository-docs}", fullName: "acme/docs", mainBranch: "main" },
      ],
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/pipes/:provider", ({ params }) =>
    HttpResponse.json({
      pipe: {
        provider: params.provider,
        connected:
          params.provider === "gitlab" ||
          params.provider === "resend" ||
          params.provider === "intercom",
        needsReauthorization: false,
        apiKeyLast4: null,
      },
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/intercom/help-centers", () =>
    HttpResponse.json({ restEndpoint: "us", helpCenters: intercomHelpCenterSummariesFixture }),
  ),
  http.get("*/v1/orgs/:organizationSlug/intercom/help-centers/:helpCenterId/collections", () =>
    HttpResponse.json({ collections: intercomCollectionSummariesFixture }),
  ),
];

export const automationEditorDisconnectedMswHandlers = [
  http.get("*/v1/orgs/:organizationSlug/projects", () =>
    HttpResponse.json({ projects: automationEditorNativeProjectsFixture }),
  ),
  http.get("*/v1/orgs/:organizationSlug/members", () =>
    HttpResponse.json({ members: automationEditorMembersFixture }),
  ),
  http.get("/api/orgs/:organizationSlug/tms-provider/connection", () =>
    HttpResponse.json({ error: "no_active_tms_provider" }, { status: 404 }),
  ),
  http.get("*/v1/orgs/:organizationSlug/tms/projects", () => HttpResponse.json({ projects: [] })),
  http.get("/api/orgs/:organizationSlug/github-installation", () =>
    HttpResponse.json({ installation: null }),
  ),
  http.get("/api/orgs/:organizationSlug/github-installation/repositories", () =>
    HttpResponse.json({ repositories: [] }),
  ),
  http.get("/api/orgs/:organizationSlug/agent-slack", () =>
    HttpResponse.json({
      slackAgent: {
        enabled: false,
        teamId: null,
        teamName: null,
      },
    }),
  ),
  http.get("/api/orgs/:organizationSlug/agent-slack/channels/verify", () =>
    HttpResponse.json({ error: "slack_not_connected" }, { status: 404 }),
  ),
  http.get("/api/orgs/:organizationSlug/contentful-connections", () =>
    HttpResponse.json({ contentfulConnections: [] }),
  ),
  http.get("*/v1/orgs/:organizationSlug/webflow-connections", () =>
    HttpResponse.json({ webflowConnections: [] }),
  ),
  http.get("*/v1/orgs/:organizationSlug/storyblok-connections", () =>
    HttpResponse.json({ storyblokConnections: [] }),
  ),
  http.get("*/api/orgs/:organizationSlug/zendesk-connections", () =>
    HttpResponse.json({ zendeskConnections: [] }),
  ),
  http.get("/api/orgs/:organizationSlug/gitlab/connection", () =>
    HttpResponse.json({ gitlabConnection: null }),
  ),
  http.get("/api/orgs/:organizationSlug/gitlab/projects", () =>
    HttpResponse.json({ projects: [] }),
  ),
  http.get("*/v1/orgs/:organizationSlug/bitbucket/repositories", () =>
    HttpResponse.json({ connected: false, repositories: [] }),
  ),
  http.get("*/v1/orgs/:organizationSlug/pipes/:provider", ({ params }) =>
    HttpResponse.json({
      pipe: {
        provider: params.provider,
        connected: false,
        needsReauthorization: false,
        apiKeyLast4: null,
      },
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/intercom/help-centers", () =>
    HttpResponse.json({ restEndpoint: "us", helpCenters: [] }),
  ),
  http.get("*/v1/orgs/:organizationSlug/intercom/help-centers/:helpCenterId/collections", () =>
    HttpResponse.json({ collections: [] }),
  ),
];

export function createAutomationDetailMswHandlers(
  automation: WorkspaceAutomationRecord,
  options?: {
    patchDelay?: number | "infinite";
    deleteDelay?: number | "infinite";
    recentRuns?: WorkspaceAutomationRunRecord[];
    brazePush?: {
      eligibleLocaleCount: number;
      mappedItemCount: number;
      pushRunInProgress: boolean;
    } | null;
    intercomPush?: {
      eligibleLocaleCount: number;
      mappedArticleCount: number;
      pushRunInProgress: boolean;
      articles?: Array<{
        articleId: string;
        sourcePath: string;
        status: "active" | "push_failed";
        eligibleLocaleCount: number;
        targetLocaleCount: number;
        eligibleLocales: string[];
        locales: Array<{
          locale: string;
          translationProgress: number;
          approvalProgress: number;
        }>;
        lastPushedAt: string | null;
        lastError: string | null;
      }>;
    } | null;
  },
) {
  const recentRuns = options?.recentRuns ?? [];
  const intercomPush = options?.intercomPush ?? null;
  const brazePush = options?.brazePush ?? null;
  return [
    ...automationEditorMswHandlers,
    http.get("/api/orgs/:organizationSlug/automations/:automationId", () =>
      HttpResponse.json({ automation, recentRuns, intercomPush, brazePush }),
    ),
    http.get("/api/orgs/:organizationSlug/automations/:automationId/ai-cost", () =>
      HttpResponse.json({
        estimate: {
          amounts: { costUsd: 0.38, leftUsd: 14.3, grantedUsd: 50 },
          credit: { level: "left", enough: true, resetAt: null },
        },
        runs: 10,
        runsPerMonth: 22,
      }),
    ),
    http.patch("/api/orgs/:organizationSlug/automations/:automationId", async ({ request }) => {
      if (options?.patchDelay !== undefined) {
        await delay(options.patchDelay);
      }
      const body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({
        automation: {
          ...automation,
          ...body,
        },
        recentRuns: [],
      });
    }),
    http.post("/api/orgs/:organizationSlug/automations/:automationId/runs", () =>
      HttpResponse.json(
        {
          automationRun: {
            id: "run_manual_001",
            automationId: automation.id,
            triggerSource: "manual",
            status: "queued",
          },
          dispatch: { outcome: "enqueued", inserted: true },
        },
        { status: 202 },
      ),
    ),
    http.delete("/api/orgs/:organizationSlug/automations/:automationId", async () => {
      if (options?.deleteDelay !== undefined) {
        await delay(options.deleteDelay);
      }
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}
