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
import { and, eq, inArray } from "drizzle-orm";

import { getInstallationOctokit } from "@/lib/agents/github/app";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import type { GithubPullRequestReviewTask } from "@/lib/workflow/types";

import { GITHUB_AUTO_REVIEW_COMMENT_AUTOMATION_ID } from "./github-auto-review-settings";
import { parseGithubRepositoryFullName } from "./github-pull-request-merge-base";
import { upsertWorkspaceAutomationPullRequestComment } from "./upsert-workspace-automation-pull-request-comment";

const logger = createLogger("github-pull-request-review-comment");

export const GITHUB_PULL_REQUEST_REVIEW_FAILED_MESSAGE =
  "This localisation review could not finish. Comment `@hyperlocalise review` to try again.";

/**
 * Whether a newer commit of the pull request has a review of its own. Every review writes in the
 * same comment, so an older one that ends later must not replace the newer one's findings.
 */
async function hasNewerReview(task: GithubPullRequestReviewTask): Promise<boolean> {
  const repository = parseGithubRepositoryFullName(task.repositoryFullName);
  if (!repository) {
    return false;
  }
  const octokit = await getInstallationOctokit(task.githubInstallationId);
  const { data: pullRequest } = await octokit.rest.pulls.get({
    ...repository,
    pull_number: task.pullRequestNumber,
  });
  if (pullRequest.head.sha === task.headSha) {
    return false;
  }
  const [newer] = await db
    .select({ id: schema.githubAgentRequests.id })
    .from(schema.githubAgentRequests)
    .where(
      and(
        inArray(schema.githubAgentRequests.requestKind, ["review", "auto_review"]),
        eq(schema.githubAgentRequests.githubInstallationId, task.githubInstallationId),
        eq(schema.githubAgentRequests.repositoryFullName, task.repositoryFullName),
        eq(schema.githubAgentRequests.pullRequestNumber, task.pullRequestNumber),
        eq(schema.githubAgentRequests.scopeKey, pullRequest.head.sha),
      ),
    )
    .limit(1);
  return Boolean(newer);
}

/** Puts a review's outcome in the pull request's review comment. False when GitHub refused it. */
export async function postGithubPullRequestReviewComment(
  task: GithubPullRequestReviewTask,
  message: string,
): Promise<boolean> {
  try {
    if (await hasNewerReview(task)) {
      return true;
    }
  } catch (error) {
    logger.warn(
      {
        pullRequestNumber: task.pullRequestNumber,
        error: error instanceof Error ? error.message : String(error),
      },
      "failed to look for a newer github pull request review",
    );
  }
  const result = await upsertWorkspaceAutomationPullRequestComment({
    installationId: task.githubInstallationId,
    repositoryFullName: task.repositoryFullName,
    automationId: GITHUB_AUTO_REVIEW_COMMENT_AUTOMATION_ID,
    commitSha: task.headSha,
    pullRequestNumber: task.pullRequestNumber,
    message,
  });
  if (isErr(result)) {
    logger.warn(
      { code: result.error.code, pullRequestNumber: task.pullRequestNumber },
      "failed to post github pull request review comment",
    );
    return false;
  }
  return true;
}
