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
import { testClient } from "hono/testing";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createGithubRepositoryAutomationDispatchRoutes } from "./github-repository-automation-dispatch.route";

const {
  runGithubRepositoryAutomationSchedulerMock,
  runGithubRepositoryAutomationWorkerMock,
  runWorkspaceAutomationSchedulerMock,
  runVisualWorkflowSchedulerMock,
  pauseArchivedWorkspacesMock,
} = vi.hoisted(() => ({
  runGithubRepositoryAutomationSchedulerMock: vi.fn(async () => ({
    processed: 1,
    enqueued: 1,
    skipped: 0,
    duplicates: 0,
  })),
  pauseArchivedWorkspacesMock: vi.fn(async () => ({ automations: 0, workflows: 0 })),
  runGithubRepositoryAutomationWorkerMock: vi.fn(async () => ({
    processed: 1,
    started: 1,
    skipped: 0,
  })),
  runWorkspaceAutomationSchedulerMock: vi.fn(async () => ({
    processed: 1,
    enqueued: 1,
    skipped: 0,
    duplicates: 0,
  })),
  runVisualWorkflowSchedulerMock: vi.fn(async () => ({
    processed: 1,
    enqueued: 1,
    skipped: 0,
    duplicates: 0,
  })),
}));

vi.mock("@/lib/agents/github/github-repository-automation-scheduler", () => ({
  runGithubRepositoryAutomationScheduler: runGithubRepositoryAutomationSchedulerMock,
}));

vi.mock("@/lib/agents/github/github-repository-automation-worker", () => ({
  runGithubRepositoryAutomationWorker: runGithubRepositoryAutomationWorkerMock,
}));

vi.mock("@/lib/agents/workspace-automation-scheduler", () => ({
  runWorkspaceAutomationScheduler: runWorkspaceAutomationSchedulerMock,
}));

vi.mock("@/lib/visual-workflows/visual-workflow-scheduler", () => ({
  runVisualWorkflowScheduler: runVisualWorkflowSchedulerMock,
}));

vi.mock("@/lib/workspace/pause-archived-workspaces", () => ({
  pauseArchivedWorkspaces: pauseArchivedWorkspacesMock,
}));

vi.mock("@/lib/env", () => ({
  env: {
    CRON_SECRET: "cron-secret",
    GITHUB_REPOSITORY_AUTOMATION_DISPATCH_MAX_REPOS_PER_TICK: 100,
  },
}));

function createClient() {
  return testClient(createGithubRepositoryAutomationDispatchRoutes());
}

describe("github repository automation dispatch cron route", () => {
  afterEach(() => {
    runGithubRepositoryAutomationSchedulerMock.mockClear();
    runGithubRepositoryAutomationWorkerMock.mockClear();
    runWorkspaceAutomationSchedulerMock.mockClear();
    runVisualWorkflowSchedulerMock.mockClear();
    pauseArchivedWorkspacesMock.mockClear();
  });

  it("runs scheduled github automation dispatch when authorized", async () => {
    const client = createClient();

    const response = await client.index.$get(
      {},
      {
        headers: {
          authorization: "Bearer cron-secret",
        },
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: {
        scheduler: {
          processed: 1,
          enqueued: 1,
          skipped: 0,
          duplicates: 0,
        },
        workspaceAutomationScheduler: {
          processed: 1,
          enqueued: 1,
          skipped: 0,
          duplicates: 0,
        },
        visualWorkflowScheduler: {
          processed: 1,
          enqueued: 1,
          skipped: 0,
          duplicates: 0,
        },
        worker: {
          processed: 1,
          started: 1,
          skipped: 0,
        },
      },
    });
    expect(pauseArchivedWorkspacesMock).toHaveBeenCalledBefore(
      runGithubRepositoryAutomationSchedulerMock,
    );
    expect(runGithubRepositoryAutomationSchedulerMock).toHaveBeenCalledTimes(1);
    expect(runWorkspaceAutomationSchedulerMock).toHaveBeenCalledTimes(1);
    expect(runVisualWorkflowSchedulerMock).toHaveBeenCalledTimes(1);
    expect(runGithubRepositoryAutomationWorkerMock).toHaveBeenCalledTimes(1);
  });
});
