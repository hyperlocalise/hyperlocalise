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
import type { GithubRepositoryAutomationPullTranslationsSummary } from "./github-repository-automation-pull-translations.types";

export type GithubRepositoryAutomationPullTranslationsError =
  | { code: "pull_translations_workflow_disabled" }
  | { code: "project_not_linked" }
  | { code: "i18n_config_not_found" }
  | { code: "target_patterns_not_configured" }
  | {
      code: "no_translation_exports_available";
      summary: GithubRepositoryAutomationPullTranslationsSummary;
    }
  | {
      code: "no_repository_changes";
      summary: GithubRepositoryAutomationPullTranslationsSummary;
    }
  | { code: "base_branch_advanced"; expectedBaseSha: string; actualBaseSha: string }
  | { code: "protected_branch"; branch: string; reason: string }
  | { code: "cannot_push_to_repository"; reason: string }
  | {
      code: "pull_translations_failed";
      message: string;
      summary: GithubRepositoryAutomationPullTranslationsSummary;
    }
  | { code: "infrastructure"; message: string };

export function isPullTranslationsSkipError(
  error: GithubRepositoryAutomationPullTranslationsError,
): boolean {
  return (
    error.code === "pull_translations_workflow_disabled" ||
    error.code === "project_not_linked" ||
    error.code === "i18n_config_not_found" ||
    error.code === "target_patterns_not_configured" ||
    error.code === "no_translation_exports_available" ||
    error.code === "no_repository_changes"
  );
}

function pullTranslationsErrorText(error: GithubRepositoryAutomationPullTranslationsError): string {
  switch (error.code) {
    case "infrastructure":
    case "pull_translations_failed":
      return error.message;
    case "base_branch_advanced":
      return `base_branch_advanced:${error.actualBaseSha}`;
    case "protected_branch":
    case "cannot_push_to_repository":
      return error.reason;
    default:
      return error.code;
  }
}

export function describePullTranslationsOutcome(
  result: Result<
    GithubRepositoryAutomationPullTranslationsSummary,
    GithubRepositoryAutomationPullTranslationsError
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
  const skipped = isPullTranslationsSkipError(error);
  return {
    status: skipped ? "skipped" : "failed",
    skipReason: skipped ? error.code : null,
    lastError: skipped ? null : pullTranslationsErrorText(error),
    resultSummary: "summary" in error ? error.summary : null,
  };
}
