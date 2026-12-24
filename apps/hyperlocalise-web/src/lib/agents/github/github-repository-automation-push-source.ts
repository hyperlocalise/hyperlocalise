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
import { createLogger } from "@/lib/log";
import { uploadRepositorySourceFilesFromSandbox } from "@/lib/file-storage/upload-repository-source-files";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";

import {
  resolveGithubRepositoryAutomationCommitRange,
  type GithubRepositoryAutomationCommitRange,
} from "./github-repository-automation-commit-range";
import {
  buildCommitRangeLogArgs,
  buildCommitScopedNameStatusDiffArgs,
  isZeroCommitSha,
  parseCommitLogLines,
  parseNameStatusDiffPathsForUpload,
  shouldSkipCommitForSourcePaths,
} from "./github-repository-automation-commits";
import { discoverI18nConfigInSandbox } from "./github-repository-automation-i18n-config";
import type { GithubRepositoryAutomationJobWithRepository } from "./github-repository-automation-jobs";
import { updateGithubRepositoryAutomationJobStatus } from "./github-repository-automation-jobs";
import type { GithubRepositoryAutomationPushSourceError } from "./github-repository-automation-push-source.errors";
import { resolveGithubRepositoryAutomationProjectId } from "./github-repository-automation-project";
import { getGithubRepositoryAutomationSettings } from "./github-repository-automation-settings-store";
import {
  createGithubRepositoryAutomationSandbox,
  listTrackedFilesInSandbox,
  runGitDiffInSandbox,
  runGitLogInSandbox,
  disposeGithubRepositoryAutomationSandbox,
} from "./github-repository-automation-sandbox";

const logger = createLogger("github-repo-automation-push-source");

export type { GithubRepositoryAutomationPushSourceError } from "./github-repository-automation-push-source.errors";
export type { GithubRepositoryAutomationPushSourceSummary } from "./github-repository-automation-push-source.types";
import type { GithubRepositoryAutomationPushSourceSummary } from "./github-repository-automation-push-source.types";

function summarizePushSourceResults(
  fileResults: Awaited<ReturnType<typeof uploadRepositorySourceFilesFromSandbox>>,
): GithubRepositoryAutomationPushSourceSummary["counts"] {
  const counts = {
    uploaded: 0,
    skipped: 0,
    failed: 0,
    unchanged: 0,
  };

  for (const result of fileResults) {
    if (result.outcome === "uploaded") {
      counts.uploaded += 1;
      continue;
    }

    if (result.outcome === "failed") {
      counts.failed += 1;
      continue;
    }

    if (result.reason === "unchanged_for_commit") {
      counts.unchanged += 1;
      continue;
    }

    counts.skipped += 1;
  }

  return counts;
}

function buildPushSourceSummary(input: {
  totalCommits: number;
  fileResults: Awaited<ReturnType<typeof uploadRepositorySourceFilesFromSandbox>>;
}): GithubRepositoryAutomationPushSourceSummary {
  return {
    totalCommits: input.totalCommits,
    counts: summarizePushSourceResults(input.fileResults),
  };
}

/** Returns how the upload ended. The caller saves it, together with the job's other workflows. */
export async function runGithubRepositoryAutomationPushSource(input: {
  job: GithubRepositoryAutomationJobWithRepository;
  workflowRunId?: string | null;
  commitRange?: GithubRepositoryAutomationCommitRange;
}): Promise<
  Result<GithubRepositoryAutomationPushSourceSummary, GithubRepositoryAutomationPushSourceError>
> {
  const job = input.job;

  if (!job.workflows.pushSource) {
    return err({ code: "push_source_workflow_disabled" });
  }

  const settingsRecord = await getGithubRepositoryAutomationSettings({
    githubInstallationRepositoryId: job.githubInstallationRepositoryId,
    githubRepositoryId: job.githubRepositoryId,
  });

  const projectId = await resolveGithubRepositoryAutomationProjectId({
    organizationId: job.organizationId,
    repositoryFullName: job.repositoryFullName,
    configuredProjectId: settingsRecord.settings.workflows.pushSource.projectId,
  });

  if (!projectId) {
    return err({ code: "project_not_linked" });
  }
  if (await projectIsArchived(projectId)) {
    return err({ code: PROJECT_ARCHIVED_ERROR.code });
  }

  const commitRangeResult: Result<
    GithubRepositoryAutomationCommitRange,
    GithubRepositoryAutomationPushSourceError
  > = input.commitRange ? ok(input.commitRange) : await resolveCommitRangeForPushSource(job);

  if (isErr(commitRangeResult)) {
    return err(commitRangeResult.error);
  }

  const { commitBefore, commitAfter } = commitRangeResult.value;

  if (!input.commitRange && !job.commitAfter) {
    await updateGithubRepositoryAutomationJobStatus({
      jobId: job.id,
      status: "running",
      commitBefore,
      commitAfter,
    });
  }

  let sandboxId: string | null = null;

  try {
    sandboxId = await createGithubRepositoryAutomationSandbox({
      installationId: job.githubInstallationId,
      repositoryFullName: job.repositoryFullName,
      revision: commitAfter,
      cloneDepth: 50,
    });

    const i18nConfig = await discoverI18nConfigInSandbox(sandboxId);
    if (!i18nConfig) {
      return err({ code: "i18n_config_not_found" });
    }

    if (i18nConfig.patterns.sourcePatterns.length === 0) {
      return err({ code: "source_patterns_not_configured" });
    }

    const logArgs = buildCommitRangeLogArgs({ commitBefore, commitAfter });
    const logResult = await runGitLogInSandbox(sandboxId, logArgs);
    if (logResult.exitCode !== 0 && isZeroCommitSha(commitBefore)) {
      return err({ code: "failed_to_list_commits" });
    }

    // The clone lacks the earlier commit after a force push or many commits. What changed since is
    // then unknown, so the newest commit counts as one without a parent: every source file is sent.
    const commits =
      logResult.exitCode === 0
        ? parseCommitLogLines(logResult.output)
        : [{ sha: commitAfter, parentSha: null }];
    const changedSourcePaths = new Set<string>();

    for (const commit of commits) {
      const nameStatusDiff = await runGitDiffInSandbox(
        sandboxId,
        buildCommitScopedNameStatusDiffArgs({
          parentSha: commit.parentSha,
          commitSha: commit.sha,
          paths: i18nConfig.patterns.sourcePatterns,
        }),
      );

      if (nameStatusDiff.exitCode !== 0) {
        return err({ code: "failed_to_read_commit_changes" });
      }

      const changedPaths = parseNameStatusDiffPathsForUpload(nameStatusDiff.output);
      const skipDecision = shouldSkipCommitForSourcePaths({
        changedPaths,
        patterns: i18nConfig.patterns,
      });

      if (skipDecision.skipped) {
        continue;
      }

      for (const path of skipDecision.paths) {
        changedSourcePaths.add(path);
      }
    }

    // A file that a later commit removed or renamed is not there to upload.
    const currentPaths =
      changedSourcePaths.size > 0
        ? await listTrackedFilesInSandbox(sandboxId, i18nConfig.patterns.sourcePatterns)
        : new Set<string>();
    const pathsToUpload = [...changedSourcePaths].filter((path) => currentPaths.has(path));

    if (pathsToUpload.length === 0) {
      const summary = buildPushSourceSummary({
        totalCommits: commits.length,
        fileResults: [],
      });

      return err({
        code: "no_relevant_source_file_changes",
        summary,
      });
    }

    const fileResults = await uploadRepositorySourceFilesFromSandbox({
      sandboxId,
      organizationId: job.organizationId,
      projectId,
      paths: pathsToUpload,
      commitSha: commitAfter,
      workflowRunId: input.workflowRunId ?? job.workflowRunId,
      uploadSurface: "github_automation",
    });

    const summary = buildPushSourceSummary({
      totalCommits: commits.length,
      fileResults,
    });

    if (summary.counts.failed > 0) {
      return err({ code: "push_source_failed", summary });
    }

    logger.info(
      {
        jobId: job.id,
        counts: summary.counts,
      },
      "github repository automation push source completed",
    );

    return ok(summary);
  } catch (error) {
    const message = error instanceof Error ? error.message : "push_source_automation_failed";

    logger.error(
      {
        jobId: job.id,
        err: error,
      },
      "github repository automation push source failed",
    );

    return err({ code: "infrastructure", message });
  } finally {
    if (sandboxId) {
      await disposeGithubRepositoryAutomationSandbox(sandboxId).catch(() => undefined);
    }
  }
}

async function resolveCommitRangeForPushSource(
  job: GithubRepositoryAutomationJobWithRepository,
): Promise<
  Result<GithubRepositoryAutomationCommitRange, GithubRepositoryAutomationPushSourceError>
> {
  try {
    const commitRange = await resolveGithubRepositoryAutomationCommitRange(job);
    return ok(commitRange);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "failed_to_resolve_commit_range_for_push_source";

    return err({ code: "infrastructure", message });
  }
}
