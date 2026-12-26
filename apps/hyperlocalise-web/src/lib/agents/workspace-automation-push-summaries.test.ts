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

import type {
  WorkspaceAutomationRecord,
  WorkspaceAutomationToolConfig,
} from "@/lib/agents/workspace-automation-types";

const mocks = vi.hoisted(() => ({
  getStoryblokPushEligibility: vi.fn(),
  getHubspotPushEligibility: vi.fn(),
  getBrazePushEligibility: vi.fn(),
  getBrazeCampaignPushEligibility: vi.fn(),
}));

vi.mock("@/lib/storyblok/push-eligibility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/storyblok/push-eligibility")>()),
  getStoryblokPushEligibility: (...args: unknown[]) => mocks.getStoryblokPushEligibility(...args),
}));

vi.mock("@/lib/hubspot/push-eligibility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hubspot/push-eligibility")>()),
  getHubspotPushEligibility: (...args: unknown[]) => mocks.getHubspotPushEligibility(...args),
}));

vi.mock("@/lib/braze/push-eligibility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/braze/push-eligibility")>()),
  getBrazePushEligibility: (...args: unknown[]) => mocks.getBrazePushEligibility(...args),
  getBrazeCampaignPushEligibility: (...args: unknown[]) =>
    mocks.getBrazeCampaignPushEligibility(...args),
}));

import { buildWorkspaceAutomationPushSummaries } from "./workspace-automation-push-summaries";

function automation(toolConfig: WorkspaceAutomationToolConfig): WorkspaceAutomationRecord {
  return {
    id: "automation-1",
    organizationId: "org-1",
    authorUserId: "user-1",
    status: "active",
    name: "Push summaries",
    instructions: "",
    projectId: "project-1",
    triggerConfig: { mode: "manual" },
    repositoryTarget: { kind: "none" },
    toolConfig,
    model: "openai/gpt-6-luna",
    configVersion: 1,
    nextRunAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

const storyblokItem = {
  documentId: "12345",
  sourcePath: "storyblok/1/home.json",
  status: "active" as const,
  eligibleLocaleCount: 1,
  targetLocaleCount: 1,
  eligibleLocales: ["de-DE"],
  locales: [],
  lastPushedAt: null,
  lastError: null,
};

const hubspotItem = {
  sourceId: "email-1",
  sourcePath: "hubspot/email-1.json",
  resourceKind: "email" as const,
  name: "Welcome",
  status: "active" as const,
  eligibleLocaleCount: 2,
  targetLocaleCount: 2,
  eligibleLocales: ["de-DE", "fr-FR"],
  locales: [],
  lastPushedAt: null,
  lastError: null,
};

describe("buildWorkspaceAutomationPushSummaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("leaves every connector null when no push tools are enabled", async () => {
    const summaries = await buildWorkspaceAutomationPushSummaries({
      organizationId: "org-1",
      automation: automation({}),
      recentRuns: [],
      includePushArticles: true,
    });

    expect(summaries).toEqual({
      intercomPush: null,
      sanityPush: null,
      webflowPush: null,
      storyblokPush: null,
      brazePush: null,
      googleDrivePush: null,
      customerIoPush: null,
      iterablePush: null,
      loopsPush: null,
      hubspotPush: null,
      mailchimpPush: null,
      zendeskPush: null,
      notionPush: null,
    });
    expect(mocks.getStoryblokPushEligibility).not.toHaveBeenCalled();
    expect(mocks.getHubspotPushEligibility).not.toHaveBeenCalled();
  });

  it("maps Storyblok eligibility onto mappedStoryCount and omits items unless requested", async () => {
    mocks.getStoryblokPushEligibility.mockResolvedValue({
      eligibleLocaleCount: 1,
      mappedStoryCount: 1,
      items: [storyblokItem],
    });

    const withItems = await buildWorkspaceAutomationPushSummaries({
      organizationId: "org-1",
      automation: automation({
        storyblok: { enabled: true } as WorkspaceAutomationToolConfig["storyblok"],
      }),
      recentRuns: [{ status: "queued", inputSnapshot: { operation: "push_approved" } }],
      includePushArticles: true,
    });
    const withoutItems = await buildWorkspaceAutomationPushSummaries({
      organizationId: "org-1",
      automation: automation({
        storyblok: { enabled: true } as WorkspaceAutomationToolConfig["storyblok"],
      }),
      recentRuns: [{ status: "queued", inputSnapshot: { operation: "import" } }],
      includePushArticles: false,
    });

    expect(withItems.storyblokPush).toEqual({
      eligibleLocaleCount: 1,
      mappedStoryCount: 1,
      pushRunInProgress: true,
      items: [storyblokItem],
    });
    expect(withoutItems.storyblokPush).toEqual({
      eligibleLocaleCount: 1,
      mappedStoryCount: 1,
      pushRunInProgress: false,
    });
    expect(mocks.getStoryblokPushEligibility).toHaveBeenNthCalledWith(1, {
      organizationId: "org-1",
      automation: expect.objectContaining({ id: "automation-1" }),
      includeLocaleProgress: true,
    });
    expect(mocks.getStoryblokPushEligibility).toHaveBeenNthCalledWith(2, {
      organizationId: "org-1",
      automation: expect.objectContaining({ id: "automation-1" }),
      includeLocaleProgress: false,
    });
  });

  it("maps HubSpot eligibility onto mappedItemCount", async () => {
    mocks.getHubspotPushEligibility.mockResolvedValue({
      eligibleLocaleCount: 2,
      mappedItemCount: 1,
      items: [hubspotItem],
    });

    const summaries = await buildWorkspaceAutomationPushSummaries({
      organizationId: "org-1",
      automation: automation({
        hubspot: { enabled: true } as WorkspaceAutomationToolConfig["hubspot"],
      }),
      recentRuns: [],
      includePushArticles: true,
    });

    expect(summaries.hubspotPush).toEqual({
      eligibleLocaleCount: 2,
      mappedItemCount: 1,
      pushRunInProgress: false,
      items: [hubspotItem],
    });
    expect(summaries.storyblokPush).toBeNull();
  });

  it("loads Braze campaign eligibility when only campaigns are enabled", async () => {
    mocks.getBrazeCampaignPushEligibility.mockResolvedValue({
      eligibleLocaleCount: 3,
      mappedItemCount: 2,
      items: [],
    });

    const summaries = await buildWorkspaceAutomationPushSummaries({
      organizationId: "org-1",
      automation: automation({
        brazeCampaigns: { enabled: true } as WorkspaceAutomationToolConfig["brazeCampaigns"],
      }),
      recentRuns: [],
      includePushArticles: false,
    });

    expect(summaries.brazePush).toEqual({
      eligibleLocaleCount: 3,
      mappedItemCount: 2,
      pushRunInProgress: false,
    });
    expect(mocks.getBrazeCampaignPushEligibility).toHaveBeenCalledTimes(1);
    expect(mocks.getBrazePushEligibility).not.toHaveBeenCalled();
  });
});
