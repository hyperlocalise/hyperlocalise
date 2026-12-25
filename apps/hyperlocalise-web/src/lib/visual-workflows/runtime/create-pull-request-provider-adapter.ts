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
import { getInstallationOctokit } from "@/lib/agents/github/app";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";

import type {
  CreatePullRequestProviderAdapter,
  PullRequestProvider,
  PullRequestProviderError,
  PullRequestProviderResult,
  PullRequestRecord,
} from "./create-pull-request-action";
import {
  resolveGitHubPullRequestTarget,
  type GitHubPullRequestTarget,
} from "./create-pull-request-github-target";

const logger = createLogger("visual-workflow-pull-request");

function failure(error: unknown): PullRequestProviderResult<never> {
  const status =
    error && typeof error === "object" && "status" in error && typeof error.status === "number"
      ? error.status
      : 0;
  const kind: PullRequestProviderError["kind"] =
    status === 401 || status === 403
      ? "permission"
      : status === 400 || status === 404 || status === 422
        ? "invalid"
        : status === 408 || status === 429 || status >= 500
          ? "unavailable"
          : "unknown_outcome";
  return { ok: false, error: { kind, code: status ? `github_http_${status}` : "github_unknown" } };
}

/**
 * The step's installation and repository, checked against the running workspace. A lookup that
 * fails before GitHub is called cannot have created anything, so it is reported as unavailable.
 */
async function workspaceTarget(input: {
  organizationId: string;
  connectionId: string;
  repositoryFullName: string;
}): Promise<PullRequestProviderResult<GitHubPullRequestTarget>> {
  try {
    const target = await resolveGitHubPullRequestTarget(input);
    if (isErr(target)) return { ok: false, error: target.error };
    return { ok: true, value: target.value };
  } catch (error) {
    logger.error(
      { organizationId: input.organizationId, ...safeErrorLogFields(error) },
      "GitHub installation lookup failed",
    );
    return { ok: false, error: { kind: "unavailable", code: "github_installation_lookup_failed" } };
  }
}

type GitHubPull = {
  id: number;
  number: number;
  html_url: string;
  state: string;
  draft?: boolean | null;
  head: { ref: string; sha: string };
  base: { ref: string; sha: string };
  created_at: string;
  updated_at: string;
};

function githubRecord(pull: GitHubPull, repositoryId: string): PullRequestRecord {
  return {
    provider: "github",
    pullRequestId: String(pull.id),
    number: pull.number,
    url: pull.html_url,
    state: pull.state,
    draft: pull.draft === true,
    headRef: pull.head.ref,
    headRevision: pull.head.sha,
    baseRef: pull.base.ref,
    baseRevision: pull.base.sha,
    repositoryId,
    createdAt: pull.created_at,
    updatedAt: pull.updated_at,
  };
}

function githubAdapter(): CreatePullRequestProviderAdapter {
  return {
    async findExisting(input) {
      try {
        if (input.signal?.aborted) throw new DOMException("Aborted", "AbortError");
        const target = await workspaceTarget(input);
        if (!target.ok) return target;
        const { installationId, ...repository } = target.value;
        const octokit = await getInstallationOctokit(installationId);
        // Only an open pull request is reused. A merged or closed one for the same branches
        // belongs to an earlier run, and new commits on the branch need a new pull request.
        const response = await octokit.rest.pulls.list({
          ...repository,
          head: `${repository.owner}:${input.headRef}`,
          base: input.baseRef,
          state: "open",
          per_page: 100,
        });
        const pull = response.data.find(
          (candidate) =>
            candidate.head.ref === input.headRef && candidate.base.ref === input.baseRef,
        );
        return {
          ok: true,
          value: pull ? githubRecord(pull as unknown as GitHubPull, input.repositoryId) : null,
        };
      } catch (error) {
        if (input.signal?.aborted) {
          return { ok: false, error: { kind: "rejected", code: "execution_cancelled" } };
        }
        return failure(error);
      }
    },
    async create(input) {
      try {
        if (input.signal?.aborted) throw new DOMException("Aborted", "AbortError");
        const target = await workspaceTarget(input);
        if (!target.ok) return target;
        const { installationId, ...repository } = target.value;
        const octokit = await getInstallationOctokit(installationId);
        const created = await octokit.rest.pulls.create({
          ...repository,
          head: input.headRef,
          base: input.baseRef,
          title: input.title,
          body: input.description,
          draft: input.draft,
        });
        return {
          ok: true,
          value: githubRecord(created.data as unknown as GitHubPull, input.repositoryId),
        };
      } catch (error) {
        if (input.signal?.aborted) {
          return { ok: false, error: { kind: "rejected", code: "execution_cancelled" } };
        }
        return failure(error);
      }
    },
    async applyReviewersAndLabels(input) {
      try {
        if (input.signal?.aborted) throw new DOMException("Aborted", "AbortError");
        const target = await workspaceTarget(input);
        if (!target.ok) return target;
        const { installationId, ...repository } = target.value;
        const octokit = await getInstallationOctokit(installationId);
        if (input.reviewers.length > 0) {
          await octokit.rest.pulls.requestReviewers({
            ...repository,
            pull_number: input.number,
            reviewers: input.reviewers,
          });
        }
        if (input.labels.length > 0) {
          await octokit.rest.issues.addLabels({
            ...repository,
            issue_number: input.number,
            labels: input.labels,
          });
        }
        return { ok: true, value: undefined };
      } catch (error) {
        if (input.signal?.aborted) {
          return { ok: false, error: { kind: "rejected", code: "execution_cancelled" } };
        }
        // Nothing here can create a pull request, so an unclear outcome is safe to retry.
        const result = failure(error);
        if (!result.ok && result.error.kind === "unknown_outcome") {
          return { ok: false, error: { ...result.error, kind: "unavailable" } };
        }
        return result;
      }
    },
  };
}

function unsupportedAdapter(
  provider: Exclude<PullRequestProvider, "github">,
): CreatePullRequestProviderAdapter {
  const unsupported = async () => ({
    ok: false as const,
    error: { kind: "rejected" as const, code: `${provider}_pull_request_unsupported` },
  });
  return {
    findExisting: unsupported,
    create: unsupported,
    applyReviewersAndLabels: unsupported,
  };
}

export function createPullRequestAdapter(
  provider: PullRequestProvider,
): CreatePullRequestProviderAdapter {
  return provider === "github" ? githubAdapter() : unsupportedAdapter(provider);
}
