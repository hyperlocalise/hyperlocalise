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
  WorkspaceAutomationRunRecord,
} from "@/lib/agents/workspace-automation-types";

import type { WorkspaceOrchestratorSession } from "../context";
import { createPushStoryblokTranslationsTool } from "./push_storyblok_translations";

const mocks = vi.hoisted(() => ({
  runPushStoryblokTranslations: vi.fn(),
  updateWorkspaceAutomationRun: vi.fn(),
}));

vi.mock("@/lib/storyblok/push-storyblok-translations", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/storyblok/push-storyblok-translations")>();
  return {
    ...actual,
    runPushStoryblokTranslations: (...args: unknown[]) =>
      mocks.runPushStoryblokTranslations(...args),
  };
});

vi.mock("@/lib/agents/workspace-automations", () => ({
  updateWorkspaceAutomationRun: (...args: unknown[]) => mocks.updateWorkspaceAutomationRun(...args),
}));

function session(
  overrides: {
    toolConfig?: WorkspaceAutomationRecord["toolConfig"];
    outputSummary?: Record<string, unknown>;
    inputSnapshot?: Record<string, unknown>;
  } = {},
): WorkspaceOrchestratorSession {
  const automation = {
    id: "automation-1",
    organizationId: "org-1",
    authorUserId: "user-1",
    status: "active",
    name: "Storyblok stories",
    instructions: "",
    projectId: "project-1",
    triggerConfig: {
      mode: "scheduled",
      schedule: { cadence: "daily", hourUtc: 9, timezone: "UTC" },
    },
    repositoryTarget: { kind: "none" },
    toolConfig: overrides.toolConfig ?? {
      storyblok: {
        enabled: true,
        connectionId: "11111111-1111-4111-8111-111111111111",
        folderSlugs: [],
        targetLocales: ["de-DE"],
        existingTranslationPolicy: "seed_empty",
        runQa: true,
      },
    },
    model: "openai/gpt-6-luna",
    configVersion: 1,
    nextRunAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } satisfies WorkspaceAutomationRecord;

  const run = {
    id: "run-1",
    automationId: automation.id,
    organizationId: automation.organizationId,
    triggerSource: "manual",
    status: "running",
    inputSnapshot: overrides.inputSnapshot ?? { operation: "push_approved" },
    outputSummary: overrides.outputSummary ?? {},
    error: null,
    githubRepositoryAutomationJobId: null,
    idempotencyKey: null,
    startedAt: null,
    completedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } satisfies WorkspaceAutomationRunRecord;

  return {
    organizationId: automation.organizationId,
    automation,
    run,
    plan: { tools: ["push_storyblok_translations"] },
    repository: null,
    composedInstructions: "",
    stepResults: {},
    terminalStatus: null,
    terminalError: null,
  };
}

const toolOptions = { toolCallId: "call-1", messages: [], context: {} };

describe("createPushStoryblokTranslationsTool", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateWorkspaceAutomationRun.mockResolvedValue(undefined);
  });

  it("rejects when Storyblok push is not configured", async () => {
    await expect(
      createPushStoryblokTranslationsTool(session({ toolConfig: {} })).execute!({}, toolOptions),
    ).rejects.toThrow("push_storyblok_translations_not_configured");
    expect(mocks.runPushStoryblokTranslations).not.toHaveBeenCalled();
  });

  it("returns a persisted push result without calling Storyblok again", async () => {
    const current = session({
      outputSummary: { pushStoryblokTranslations: { pushedLocales: 2, failedLocales: 0 } },
    });

    await expect(
      createPushStoryblokTranslationsTool(current).execute!({}, toolOptions),
    ).resolves.toEqual({
      pushedLocales: 2,
      failedLocales: 0,
    });
    expect(mocks.runPushStoryblokTranslations).not.toHaveBeenCalled();
  });

  it("forwards selected source paths and fails the run when nothing pushes", async () => {
    mocks.runPushStoryblokTranslations.mockResolvedValue({
      pushedLocales: 0,
      skippedLocales: 1,
      failedLocales: 2,
      outcomes: [],
    });
    const current = session({
      inputSnapshot: {
        operation: "push_approved",
        sourcePaths: ["storyblok/1/home.json", ""],
      },
    });

    await expect(
      createPushStoryblokTranslationsTool(current).execute!(
        { summary: "  nightly  " },
        toolOptions,
      ),
    ).resolves.toEqual({
      pushedLocales: 0,
      skippedLocales: 1,
      failedLocales: 2,
      outcomes: [],
      summary: "nightly",
    });

    expect(current.terminalStatus).toBe("failed");
    expect(current.terminalError).toBe("storyblok_push_failed");
    expect(mocks.runPushStoryblokTranslations).toHaveBeenCalledWith({
      organizationId: "org-1",
      automation: current.automation,
      sourcePaths: ["storyblok/1/home.json"],
    });
  });
});
