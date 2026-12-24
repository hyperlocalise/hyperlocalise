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
  getPullRequest: vi.fn(),
  newerRequests: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@/lib/agents/github/app", () => ({
  getInstallationOctokit: async () => ({ rest: { pulls: { get: mocks.getPullRequest } } }),
}));
vi.mock("@/lib/database/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/database/client")>()),
  db: { select: () => ({ from: () => ({ where: () => ({ limit: mocks.newerRequests }) }) }) },
}));
vi.mock("./upsert-workspace-automation-pull-request-comment", () => ({
  upsertWorkspaceAutomationPullRequestComment: mocks.upsert,
}));
vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return { createLogger: () => createTestLogger() };
});

import { postGithubPullRequestReviewComment } from "./github-pull-request-review-comment";

const TASK = {
  organizationId: "org_123",
  githubInstallationId: "123",
  repositoryFullName: "acme/app",
  pullRequestNumber: 42,
  headSha: "old",
  baseSha: "base",
  additionalPrompt: null,
  trigger: "auto_review" as const,
};

describe("postGithubPullRequestReviewComment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPullRequest.mockResolvedValue({ data: { head: { sha: "old" } } });
    mocks.newerRequests.mockResolvedValue([]);
    mocks.upsert.mockResolvedValue(ok({ status: "updated" }));
  });

  it("posts the review of the last commit", async () => {
    await expect(postGithubPullRequestReviewComment(TASK, "Fine")).resolves.toBe(true);
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ commitSha: "old", pullRequestNumber: 42, message: "Fine" }),
    );
  });

  it("does not replace the review of a newer commit", async () => {
    mocks.getPullRequest.mockResolvedValue({ data: { head: { sha: "new" } } });
    mocks.newerRequests.mockResolvedValue([{ id: "request_2" }]);
    await expect(postGithubPullRequestReviewComment(TASK, "Fine")).resolves.toBe(true);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("posts when the newer commit has no review, or GitHub does not say", async () => {
    mocks.getPullRequest.mockResolvedValueOnce({ data: { head: { sha: "new" } } });
    await postGithubPullRequestReviewComment(TASK, "Fine");
    mocks.getPullRequest.mockRejectedValueOnce(new Error("down"));
    await postGithubPullRequestReviewComment(TASK, "Fine");
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
  });

  it("is false when GitHub refuses the comment", async () => {
    mocks.upsert.mockResolvedValue(err({ code: "github_comment_failed" }));
    await expect(postGithubPullRequestReviewComment(TASK, "Fine")).resolves.toBe(false);
  });
});
