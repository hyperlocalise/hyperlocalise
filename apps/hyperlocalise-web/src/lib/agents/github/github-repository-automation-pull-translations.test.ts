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

import type { GithubRepositoryAutomationJobWithRepository } from "./github-repository-automation-jobs";

const mocks = vi.hoisted(() => ({
  commitPush: vi.fn(),
  hasDiffAgainstBase: vi.fn(),
  listCandidates: vi.fn(),
  updateJobStatus: vi.fn(),
}));

vi.mock("@/lib/agents/repository-write-gate", () => ({
  canPushToGitHubRepository: async () => ({ canPush: true }),
}));

vi.mock("./github-repository-automation-settings-store", () => ({
  getGithubRepositoryAutomationSettings: async () => ({
    settings: { workflows: { pullTranslations: { projectId: "project-1" } } },
  }),
}));

vi.mock("./github-repository-automation-project", () => ({
  resolveGithubRepositoryAutomationProjectId: async () => "project-1",
}));

vi.mock("./github-repository-automation-sandbox", () => ({
  createGithubRepositoryAutomationSandbox: async () => "sbx-1",
  disposeGithubRepositoryAutomationSandbox: async () => undefined,
}));

vi.mock("./github-repository-automation-i18n-config", () => ({
  discoverI18nConfigInSandbox: async () => ({
    configPath: "i18n.json",
    patterns: { targetPatterns: ["locales/[locale].json"] },
  }),
  loadI18nConfigJsonFromSandbox: async () => ({}),
}));

vi.mock("./github-repository-automation-jobs", () => ({
  updateGithubRepositoryAutomationJobStatus: mocks.updateJobStatus,
}));

vi.mock("./github-repository-automation-pull-translations-export", () => ({
  listPullTranslationExportCandidates: mocks.listCandidates,
}));

vi.mock("./github-repository-automation-pull-translations.errors", () => ({
  persistPullTranslationsFailedJob: vi.fn(async () => undefined),
  persistPullTranslationsSkippedJob: vi.fn(async () => undefined),
}));

vi.mock("./github-repository-automation-pull-translations-pr", () => ({
  commitPushAndCreatePullTranslationsPullRequest: mocks.commitPush,
  hasDiffAgainstBase: mocks.hasDiffAgainstBase,
  verifyExpectedBaseBranchHead: async () => ({ ok: true }),
}));

import { runGithubRepositoryAutomationPullTranslations } from "./github-repository-automation-pull-translations";

function automationJob(id: string): GithubRepositoryAutomationJobWithRepository {
  return {
    id,
    idempotencyKey: id,
    organizationId: "org-1",
    githubInstallationRepositoryId: "installation-repo-1",
    githubInstallationId: "123",
    githubRepositoryId: "456",
    configVersion: 1,
    triggerMode: "push",
    status: "running",
    skipReason: null,
    triggerBranch: "main",
    commitBefore: "before-sha",
    commitAfter: "after-sha",
    workflows: {
      pushSource: false,
      pullTranslations: true,
      validation: false,
      validationBlockOnFailure: false,
      statusCheck: { enabled: false, mode: "advisory" },
    },
    resultSummary: null,
    githubDeliveryId: null,
    scheduledRunAt: null,
    workflowRunId: null,
    githubCheckRunId: null,
    lastError: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    completedAt: null,
    organizationSlug: null,
    repositoryFullName: "acme/web",
    defaultBranch: "main",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listCandidates.mockResolvedValue([
    {
      sourcePath: "locales/en.json",
      targetPath: "locales/fr.json",
      locale: "fr",
      content: Buffer.from("{}"),
    },
  ]);
  mocks.hasDiffAgainstBase.mockResolvedValue(true);
  mocks.commitPush.mockResolvedValue({
    pullRequestUrl: "https://github.com/acme/web/pull/7",
    pullRequestNumber: 7,
    updated: true,
    pushed: true,
  });
});

describe("runGithubRepositoryAutomationPullTranslations", () => {
  it("updates one pull request per repository and base branch across runs", async () => {
    const commitRange = { commitBefore: "before-sha", commitAfter: "after-sha" };
    await runGithubRepositoryAutomationPullTranslations({
      job: automationJob("job-1"),
      commitRange,
    });
    await runGithubRepositoryAutomationPullTranslations({
      job: automationJob("job-2"),
      commitRange,
    });

    expect(mocks.commitPush).toHaveBeenCalledTimes(2);
    const [first, second] = mocks.commitPush.mock.calls.map((call) => call[0]);
    expect(first).toMatchObject({
      branchName: "hyperlocalise/translations-automation-installation-repo-1/main",
      reuseBranch: true,
    });
    expect(second.branchName).toBe(first.branchName);
  });

  it("counts files as skipped when the open pull request already has them", async () => {
    mocks.commitPush.mockResolvedValue({
      pullRequestUrl: "https://github.com/acme/web/pull/7",
      pullRequestNumber: 7,
      updated: false,
      pushed: false,
    });

    const result = await runGithubRepositoryAutomationPullTranslations({
      job: automationJob("job-1"),
      commitRange: { commitBefore: "before-sha", commitAfter: "after-sha" },
    });

    expect(result).toMatchObject({
      ok: true,
      value: { counts: { planned: 1, written: 0, skipped: 1, failed: 0 } },
    });
  });
});
