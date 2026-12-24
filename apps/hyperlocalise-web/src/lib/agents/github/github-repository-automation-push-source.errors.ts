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
import { isErr, type Result } from "@/lib/primitives/result/results";

import type { GithubRepositoryAutomationWorkflowOutcome } from "./github-repository-automation-outcome";
import type { GithubRepositoryAutomationPushSourceSummary } from "./github-repository-automation-push-source.types";

export type GithubRepositoryAutomationPushSourceError =
  | { code: "push_source_workflow_disabled" }
  | { code: "project_not_linked" }
  | { code: "project_archived" }
  | { code: "i18n_config_not_found" }
  | { code: "source_patterns_not_configured" }
  | {
      code: "no_relevant_source_file_changes";
      summary: GithubRepositoryAutomationPushSourceSummary;
    }
  | { code: "failed_to_list_commits" }
  | { code: "failed_to_read_commit_changes" }
  | {
      code: "push_source_failed";
      summary: GithubRepositoryAutomationPushSourceSummary;
    }
  | { code: "infrastructure"; message: string };

export function isPushSourceSkipError(error: GithubRepositoryAutomationPushSourceError): boolean {
  return (
    error.code === "push_source_workflow_disabled" ||
    error.code === "project_not_linked" ||
    error.code === "project_archived" ||
    error.code === "i18n_config_not_found" ||
    error.code === "source_patterns_not_configured" ||
    error.code === "no_relevant_source_file_changes"
  );
}

export function describePushSourceOutcome(
  result: Result<
    GithubRepositoryAutomationPushSourceSummary,
    GithubRepositoryAutomationPushSourceError
  >,
): GithubRepositoryAutomationWorkflowOutcome {
  if (!isErr(result)) {
    return {
      status: "succeeded",
      skipReason: null,
      lastError: null,
      resultSummary: result.value,
    };
  }

  const { error } = result;
  const skipped = isPushSourceSkipError(error);
  return {
    status: skipped ? "skipped" : "failed",
    skipReason: skipped ? error.code : null,
    lastError: skipped ? null : error.code === "infrastructure" ? error.message : error.code,
    resultSummary: "summary" in error ? error.summary : null,
  };
}
