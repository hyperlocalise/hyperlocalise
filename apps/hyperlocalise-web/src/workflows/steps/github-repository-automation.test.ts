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

const mocks = vi.hoisted(() => ({
  workflows: {} as Record<string, unknown>,
  job: {} as Record<string, unknown>,
  updates: [] as Record<string, unknown>[],
  completeCheckRun: vi.fn<(input: { conclusion: string; summary: string }) => Promise<void>>(),
  pushSource: vi.fn(),
  pullTranslations: vi.fn(),
  validation: vi.fn(),
}));

vi.mock("@/lib/agents/github/github-repository-automation-jobs", () => ({
  getGithubRepositoryAutomationJobById: async (id: string) => ({
    id,
    githubInstallationId: "1",
    githubRepositoryId: "2",
    repositoryFullName: "acme/web",
    organizationSlug: "acme",
    commitBefore: "before",
    commitAfter: "after",
    githubCheckRunId: "9",
    workflows: { ...mocks.workflows, statusCheck: { enabled: true, mode: "blocking" } },
    ...mocks.job,
    ...mocks.updates.at(-1),
  }),
  updateGithubRepositoryAutomationJobStatus: async (update: Record<string, unknown>) => {
    mocks.updates.push(update);
  },
}));
vi.mock("@/lib/agents/github/github-repository-automation-commit-range", () => ({
  resolveGithubRepositoryAutomationCommitRange: async () => ({
    commitBefore: "last-run",
    commitAfter: "head",
  }),
}));
vi.mock("@/lib/agents/github/github-repository-automation-check-run", () => ({
  completeGithubRepositoryAutomationCheckRun: mocks.completeCheckRun,
  createGithubRepositoryAutomationCheckRun: vi.fn(),
  resolveGithubAutomationCheckConclusion: ({ status }: { status: string }) =>
    ({ succeeded: "success", failed: "failure", skipped: "skipped" })[status],
}));
vi.mock("@/lib/agents/github/github-repository-automation-push-source", () => ({
  runGithubRepositoryAutomationPushSource: mocks.pushSource,
}));
vi.mock("@/lib/agents/github/github-repository-automation-pull-translations", () => ({
  runGithubRepositoryAutomationPullTranslations: mocks.pullTranslations,
}));
vi.mock("@/lib/agents/github/github-repository-automation-validation", () => ({
  runGithubRepositoryAutomationValidation: mocks.validation,
}));

import { runGithubRepositoryAutomationJobStep } from "./github-repository-automation";

const upload = { totalCommits: 1, counts: { uploaded: 1, skipped: 0, failed: 0, unchanged: 0 } };
const failedUpload = err({ code: "push_source_failed", summary: upload });
const pull = { branchName: "translations", pullRequestNumber: 7 };
const passedValidation = {
  status: "succeeded",
  skipReason: null,
  lastError: null,
  resultSummary: { totalCommits: 1 },
};

async function runJob() {
  return runGithubRepositoryAutomationJobStep({ jobId: "job-1", workflowRunId: "run-1" });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.updates.length = 0;
  mocks.job = {};
  mocks.workflows = { pushSource: true, pullTranslations: true, validation: false };
  mocks.pushSource.mockResolvedValue(ok(upload));
  mocks.pullTranslations.mockResolvedValue(ok(pull));
  mocks.validation.mockResolvedValue(passedValidation);
});

describe("runGithubRepositoryAutomationJobStep", () => {
  it("reports a failed upload although the pull after it succeeded", async () => {
    mocks.pushSource.mockResolvedValue(failedUpload);

    await runJob();

    expect(mocks.updates).toEqual([
      {
        jobId: "job-1",
        status: "failed",
        skipReason: null,
        lastError: "push_source_failed",
        resultSummary: {
          pushSource: { status: "failed", lastError: "push_source_failed", ...upload },
          pullTranslations: { status: "succeeded", ...pull },
        },
      },
    ]);
    expect(mocks.completeCheckRun).toHaveBeenCalledOnce();
    expect(mocks.completeCheckRun.mock.calls[0]![0]).toMatchObject({
      conclusion: "failure",
      summary: expect.stringContaining("push_source_failed"),
    });
  });

  it("saves one status, a success, when only the upload had work", async () => {
    mocks.pullTranslations.mockResolvedValue(
      err({ code: "no_translation_exports_available", summary: { branchName: "translations" } }),
    );

    await runJob();

    expect(mocks.updates).toEqual([
      expect.objectContaining({ status: "succeeded", skipReason: null, lastError: null }),
    ]);
    expect(mocks.completeCheckRun.mock.calls[0]![0]).toMatchObject({ conclusion: "success" });
  });

  it("keeps what the upload did when the pull breaks", async () => {
    mocks.pullTranslations.mockResolvedValue(
      err({ code: "infrastructure", message: "no sandbox" }),
    );

    await expect(runJob()).rejects.toThrow("no sandbox");

    expect(mocks.updates).toEqual([
      expect.objectContaining({
        status: "failed",
        lastError: "no sandbox",
        resultSummary: expect.objectContaining({
          pushSource: expect.objectContaining({ status: "succeeded" }),
        }),
      }),
    ]);
    expect(mocks.completeCheckRun.mock.calls[0]![0]).toMatchObject({ conclusion: "failure" });
  });

  it("saves the branch of a scheduled job, so that the next one starts after it", async () => {
    mocks.job = {
      commitBefore: null,
      commitAfter: null,
      triggerBranch: null,
      defaultBranch: "main",
    };

    await runJob();

    expect(mocks.updates[0]).toEqual({
      jobId: "job-1",
      status: "running",
      triggerBranch: "main",
      commitBefore: "last-run",
      commitAfter: "head",
    });
  });

  it("leaves the check run to validation, unless another workflow failed", async () => {
    mocks.workflows.validation = true;
    await runJob();
    expect(mocks.completeCheckRun).not.toHaveBeenCalled();

    mocks.pushSource.mockResolvedValue(failedUpload);
    await runJob();
    expect(mocks.completeCheckRun).toHaveBeenCalledOnce();
    expect(mocks.completeCheckRun.mock.calls[0]![0]).toMatchObject({ conclusion: "failure" });
  });
});
