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

/** How one workflow of an automation job ended. */
export type GithubRepositoryAutomationWorkflowOutcome = {
  status: "succeeded" | "failed" | "skipped";
  skipReason: string | null;
  lastError: string | null;
  resultSummary: Record<string, unknown> | null;
};

type WorkflowName = "pushSource" | "pullTranslations" | "validation";

/**
 * How a job ended, from the workflows it ran: failed if one of them failed, succeeded if one did
 * its work, and skipped only if all were skipped. With several workflows, the summary holds each
 * one's own status and summary under its name.
 */
export function combineGithubRepositoryAutomationOutcomes(
  outcomes: Partial<Record<WorkflowName, GithubRepositoryAutomationWorkflowOutcome>>,
): GithubRepositoryAutomationWorkflowOutcome {
  const entries = Object.entries(outcomes);
  const [first] = entries;
  if (first && entries.length === 1) {
    return first[1];
  }

  const all = entries.map(([, outcome]) => outcome);
  const errors = all.flatMap(({ status, lastError }) =>
    status === "failed" && lastError ? [lastError] : [],
  );
  const status = all.some((outcome) => outcome.status === "failed")
    ? "failed"
    : all.some((outcome) => outcome.status === "succeeded")
      ? "succeeded"
      : "skipped";

  return {
    status,
    skipReason: status === "skipped" ? (all.at(-1)?.skipReason ?? null) : null,
    lastError: errors.length > 0 ? errors.join("; ") : null,
    resultSummary: Object.fromEntries(
      entries.map(([name, outcome]) => [
        name,
        {
          status: outcome.status,
          ...(outcome.skipReason ? { skipReason: outcome.skipReason } : {}),
          ...(outcome.lastError ? { lastError: outcome.lastError } : {}),
          ...outcome.resultSummary,
        },
      ]),
    ),
  };
}
