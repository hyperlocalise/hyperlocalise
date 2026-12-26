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

import { runRepositoryLocalisationAgentForCommit } from "./github-repository-automation-agent";
import {
  listGithubRepositoryAutomationCommitResults,
  summarizeCommitResults,
  upsertGithubRepositoryAutomationCommitResult,
} from "./github-repository-automation-commit-results";
import {
  buildCommitRangeLogArgs,
  buildCommitScopedDiffArgs,
  buildCommitScopedPatchArgs,
  buildMergeCommitPathsArgs,
  buildSuggestedFixesFromHlCheckReport,
  classifyHlCheckReport,
  EMPTY_TREE_SHA,
  parseCommitLogLines,
  parseNameOnlyDiffPaths,
  shouldSkipCommitForPaths,
} from "./github-repository-automation-commits";
import {
  completeGithubRepositoryAutomationCheckRun,
  createGithubRepositoryAutomationCheckRun,
  resolveGithubAutomationCheckConclusion,
  type GithubRepositoryAutomationCheckConclusion,
} from "./github-repository-automation-check-run";
import { discoverI18nConfigInSandbox } from "./github-repository-automation-i18n-config";
import { runHlCheckDiffInSandbox } from "./github-repository-automation-hl-check";
import type { GithubRepositoryAutomationJobWithRepository } from "./github-repository-automation-jobs";
import {
  resolveGithubRepositoryAutomationCommitRange,
  type GithubRepositoryAutomationCommitRange,
} from "./github-repository-automation-commit-range";
import { updateGithubRepositoryAutomationJobStatus } from "./github-repository-automation-jobs";
import type { GithubRepositoryAutomationWorkflowOutcome } from "./github-repository-automation-outcome";
import {
  checkoutCommitInSandbox,
  createGithubRepositoryAutomationSandbox,
  isFirstCommitInSandbox,
  runGitDiffInSandbox,
  runGitLogInSandbox,
  disposeGithubRepositoryAutomationSandbox,
} from "./github-repository-automation-sandbox";

const logger = createLogger("github-repo-automation-validation");

const MAX_DIFF_EXCERPT_CHARS = 12_000;

function truncateDiff(diff: string): string {
  if (diff.length <= MAX_DIFF_EXCERPT_CHARS) {
    return diff;
  }
  return `${diff.slice(0, MAX_DIFF_EXCERPT_CHARS)}\n\n[diff truncated]`;
}

function resolveJobFinalStatus(input: {
  summary: ReturnType<typeof summarizeCommitResults>;
  blockOnFailure: boolean;
}): "succeeded" | "failed" {
  if (!input.summary.hasBlockingFailures) {
    return "succeeded";
  }

  return input.blockOnFailure ? "failed" : "succeeded";
}

function buildCheckRunSummary(summary: ReturnType<typeof summarizeCommitResults>): string {
  const counts = summary.counts as Record<string, number>;
  const totalCommits = typeof summary.totalCommits === "number" ? summary.totalCommits : 0;
  const lines = [
    `Validated ${totalCommits} commit(s).`,
    `Passed: ${counts.passed ?? 0}, warnings: ${counts.warning ?? 0}, failed: ${counts.failed ?? 0}, skipped: ${counts.skipped ?? 0}, errors: ${counts.error ?? 0}.`,
  ];

  if (summary.hasBlockingFailures) {
    lines.push("Blocking localization findings were detected.");
  } else if (summary.hasInfrastructureErrors) {
    lines.push(
      "Infrastructure errors occurred during validation; localization findings were not blocking.",
    );
  } else {
    lines.push("No blocking localization findings were detected.");
  }

  return lines.join(" ");
}

function resolveCheckRunConclusion(input: {
  statusCheckMode: "advisory" | "blocking";
  finalStatus: "succeeded" | "failed";
  summary: ReturnType<typeof summarizeCommitResults>;
}): GithubRepositoryAutomationCheckConclusion {
  if (input.finalStatus === "failed") {
    return resolveGithubAutomationCheckConclusion({
      statusCheckMode: input.statusCheckMode,
      status: "failed",
    });
  }

  if (input.summary.hasInfrastructureErrors) {
    return "neutral";
  }

  return "success";
}

/**
 * Validates the job's commits and completes its check run. Returns how it ended, which the caller
 * saves together with the job's other workflows.
 */
export async function runGithubRepositoryAutomationValidation(input: {
  job: GithubRepositoryAutomationJobWithRepository;
  workflowRunId?: string | null;
  commitRange?: GithubRepositoryAutomationCommitRange;
}): Promise<GithubRepositoryAutomationWorkflowOutcome> {
  const job = input.job;
  const workflows = job.workflows;

  if (!workflows.validation) {
    return {
      status: "skipped",
      skipReason: "validation_workflow_disabled",
      lastError: null,
      resultSummary: null,
    };
  }

  const blockOnFailure = workflows.validationBlockOnFailure ?? true;
  const { commitBefore, commitAfter } =
    input.commitRange ?? (await resolveGithubRepositoryAutomationCommitRange(job));

  if (!input.commitRange && !job.commitAfter) {
    await updateGithubRepositoryAutomationJobStatus({
      jobId: job.id,
      status: "running",
      commitBefore,
      commitAfter,
    });
  }

  const checkRunDetails = {
    organizationSlug: job.organizationSlug,
    githubRepositoryId: job.githubRepositoryId,
    jobId: job.id,
  };

  let sandboxId: string | null = null;
  let checkRunId: string | null = job.githubCheckRunId;
  const shouldPublishCheckRun = job.workflows.statusCheck.enabled;

  try {
    if (shouldPublishCheckRun && !checkRunId) {
      checkRunId = await createGithubRepositoryAutomationCheckRun({
        installationId: job.githubInstallationId,
        repositoryFullName: job.repositoryFullName,
        headSha: commitAfter,
        ...checkRunDetails,
      });
      if (checkRunId) {
        await updateGithubRepositoryAutomationJobStatus({
          jobId: job.id,
          status: "running",
          githubCheckRunId: checkRunId,
        });
      }
    }

    sandboxId = await createGithubRepositoryAutomationSandbox({
      installationId: job.githubInstallationId,
      repositoryFullName: job.repositoryFullName,
      revision: commitAfter,
      cloneDepth: 50,
    });

    const i18nConfig = await discoverI18nConfigInSandbox(sandboxId);
    if (!i18nConfig) {
      await upsertGithubRepositoryAutomationCommitResult({
        jobId: job.id,
        commitSha: commitAfter,
        parentCommitSha: commitBefore,
        status: "skipped",
        skipReason: "i18n_config_not_found",
      });

      const summary = summarizeCommitResults(
        await listGithubRepositoryAutomationCommitResults({ jobId: job.id }),
      );

      if (checkRunId) {
        await completeGithubRepositoryAutomationCheckRun({
          installationId: job.githubInstallationId,
          repositoryFullName: job.repositoryFullName,
          checkRunId,
          conclusion: "neutral",
          summary: "No Hyperlocalise i18n config was found in the repository.",
          ...checkRunDetails,
        });
      }

      return { status: "succeeded", skipReason: null, lastError: null, resultSummary: summary };
    }

    const logArgs = buildCommitRangeLogArgs({ commitBefore, commitAfter });
    let logResult = await runGitLogInSandbox(sandboxId, logArgs);
    if (logResult.exitCode !== 0 && commitBefore) {
      // The clone lacks the earlier commit after a force push or many commits: check the latest ones.
      logResult = await runGitLogInSandbox(
        sandboxId,
        buildCommitRangeLogArgs({ commitBefore: null, commitAfter }),
      );
    }
    if (logResult.exitCode !== 0) {
      throw new Error("failed to list commits for automation validation");
    }

    const commits = parseCommitLogLines(logResult.output);
    if (commits.length === 0) {
      await upsertGithubRepositoryAutomationCommitResult({
        jobId: job.id,
        commitSha: commitAfter,
        parentCommitSha: commitBefore,
        status: "skipped",
        skipReason: "no_commits_in_range",
      });
    }

    for (const commit of commits) {
      // Git lists a merge commit's parents with spaces between them. The first is the branch it went into.
      const parents = commit.parentSha?.split(" ") ?? [];
      const parentSha = parents[0] ?? null;

      // What the oldest commit of a clone changed is unknown. Checking all its files would blame it
      // for older problems.
      if (!parentSha && !(await isFirstCommitInSandbox(sandboxId, commit.sha))) {
        await upsertGithubRepositoryAutomationCommitResult({
          jobId: job.id,
          commitSha: commit.sha,
          parentCommitSha: null,
          status: "skipped",
          skipReason: "parent_commit_not_cloned",
        });
        continue;
      }

      // Every file of a repository's first commit is new.
      const diffFrom = parentSha ?? EMPTY_TREE_SHA;
      await checkoutCommitInSandbox(sandboxId, commit.sha);

      const paths = [...i18nConfig.patterns.sourcePatterns, ...i18nConfig.patterns.targetPatterns];
      const nameOnlyDiff = await runGitDiffInSandbox(
        sandboxId,
        parents.length > 1
          ? buildMergeCommitPathsArgs({ commitSha: commit.sha, paths })
          : buildCommitScopedDiffArgs({ parentSha: diffFrom, commitSha: commit.sha, paths }),
      );

      if (nameOnlyDiff.exitCode !== 0) {
        await upsertGithubRepositoryAutomationCommitResult({
          jobId: job.id,
          commitSha: commit.sha,
          parentCommitSha: parentSha,
          status: "error",
          skipReason: "failed_to_build_commit_diff",
        });
        continue;
      }

      const changedPaths = parseNameOnlyDiffPaths(nameOnlyDiff.output);
      const skipDecision = shouldSkipCommitForPaths({
        changedPaths,
        patterns: i18nConfig.patterns,
      });

      if (skipDecision.skipped) {
        await upsertGithubRepositoryAutomationCommitResult({
          jobId: job.id,
          commitSha: commit.sha,
          parentCommitSha: parentSha,
          status: "skipped",
          skipReason: skipDecision.reason,
          changedPaths,
        });
        continue;
      }

      const patchDiff = await runGitDiffInSandbox(
        sandboxId,
        buildCommitScopedPatchArgs({
          parentSha: diffFrom,
          commitSha: commit.sha,
          paths: skipDecision.paths,
        }),
      );

      if (patchDiff.exitCode !== 0) {
        await upsertGithubRepositoryAutomationCommitResult({
          jobId: job.id,
          commitSha: commit.sha,
          parentCommitSha: parentSha,
          status: "error",
          skipReason: "failed_to_build_commit_diff",
          changedPaths: skipDecision.paths,
        });
        continue;
      }

      let hlCheckReport = null;
      let hlStatus: "passed" | "warning" | "failed" | "error" = "passed";
      let agentSummary: string | null = null;
      let suggestedFixes: Record<string, unknown>[] | null = null;

      try {
        hlCheckReport = await runHlCheckDiffInSandbox({
          sandboxId,
          configPath: i18nConfig.configPath,
          diffPatch: patchDiff.output,
        });
        hlStatus = classifyHlCheckReport(hlCheckReport);
        suggestedFixes = buildSuggestedFixesFromHlCheckReport(hlCheckReport);
      } catch (error) {
        hlStatus = "error";
        await upsertGithubRepositoryAutomationCommitResult({
          jobId: job.id,
          commitSha: commit.sha,
          parentCommitSha: parentSha,
          status: "error",
          skipReason: "hl_check_failed",
          changedPaths: skipDecision.paths,
          agentSummary: error instanceof Error ? error.message : "hl check failed",
        });
        continue;
      }

      try {
        agentSummary = await runRepositoryLocalisationAgentForCommit({
          organizationId: job.organizationId,
          sandboxId,
          workflowRunId: input.workflowRunId,
          commitSha: commit.sha,
          parentCommitSha: parentSha,
          changedPaths: skipDecision.paths,
          diffExcerpt: truncateDiff(patchDiff.output),
        });
      } catch (error) {
        logger.warn(
          {
            jobId: job.id,
            commitSha: commit.sha,
          },
          "repository localization agent failed for commit",
        );
        agentSummary =
          error instanceof Error ? error.message : "repository localization agent failed";
        if (hlStatus === "passed") {
          hlStatus = "warning";
        }
      }

      await upsertGithubRepositoryAutomationCommitResult({
        jobId: job.id,
        commitSha: commit.sha,
        parentCommitSha: parentSha,
        status: hlStatus,
        changedPaths: skipDecision.paths,
        hlCheckReport,
        agentSummary,
        suggestedFixes,
      });
    }

    const results = await listGithubRepositoryAutomationCommitResults({ jobId: job.id });
    const summary = summarizeCommitResults(results);
    const finalStatus = resolveJobFinalStatus({ summary, blockOnFailure });

    if (checkRunId) {
      await completeGithubRepositoryAutomationCheckRun({
        installationId: job.githubInstallationId,
        repositoryFullName: job.repositoryFullName,
        checkRunId,
        conclusion: resolveCheckRunConclusion({
          statusCheckMode: job.workflows.statusCheck.mode,
          finalStatus,
          summary,
        }),
        summary: buildCheckRunSummary(summary),
        ...checkRunDetails,
      });
    }

    return {
      status: finalStatus,
      skipReason: null,
      lastError: finalStatus === "failed" ? "localization_validation_failed" : null,
      resultSummary: summary,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "automation validation failed";

    if (checkRunId) {
      await completeGithubRepositoryAutomationCheckRun({
        installationId: job.githubInstallationId,
        repositoryFullName: job.repositoryFullName,
        checkRunId,
        conclusion: resolveGithubAutomationCheckConclusion({
          statusCheckMode: job.workflows.statusCheck.mode,
          status: "failed",
        }),
        summary: message,
        ...checkRunDetails,
      }).catch(() => undefined);
    }

    throw error;
  } finally {
    if (sandboxId) {
      await disposeGithubRepositoryAutomationSandbox(sandboxId).catch(() => undefined);
    }
  }
}
