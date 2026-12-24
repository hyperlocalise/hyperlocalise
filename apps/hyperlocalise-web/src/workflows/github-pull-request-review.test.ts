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

const mocks = vi.hoisted(() => ({ review: vi.fn(), reportFailure: vi.fn() }));

vi.mock("workflow", () => ({ getWorkflowMetadata: () => ({ workflowRunId: "run_123" }) }));
vi.mock("./steps/github-pull-request-review", () => ({
  runGithubPullRequestReviewJobStep: mocks.review,
  reportGithubPullRequestReviewFailureStep: mocks.reportFailure,
}));

import { githubPullRequestReviewWorkflow } from "./github-pull-request-review";

const TASK = {
  organizationId: "org_123",
  githubInstallationId: "123",
  repositoryFullName: "acme/app",
  pullRequestNumber: 42,
  headSha: "head",
  baseSha: "base",
  additionalPrompt: null,
  trigger: "auto_review" as const,
};

describe("githubPullRequestReviewWorkflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the review", async () => {
    mocks.review.mockResolvedValue({ ok: true, summary: "Fine" });
    await expect(githubPullRequestReviewWorkflow(TASK)).resolves.toEqual({
      ok: true,
      workflowRunId: "run_123",
      summary: "Fine",
    });
    expect(mocks.reportFailure).not.toHaveBeenCalled();
  });

  it("says in the pull request that a review failed, and still fails", async () => {
    mocks.review.mockRejectedValue(new Error("AI is down"));
    await expect(githubPullRequestReviewWorkflow(TASK)).rejects.toThrow("AI is down");
    expect(mocks.reportFailure).toHaveBeenCalledWith(TASK);
  });
});
