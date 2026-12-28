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
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";

import type { VisualIssuePriority, VisualIssueTracker } from "../schema/types";
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";

const TRACKER_NAMES: Record<VisualIssueTracker, string> = { linear: "Linear", jira: "Jira" };

/** The answer got lost between us and go-svc, or between go-svc and the tracker. */
const OUTCOME_UNKNOWN_CODES: ReadonlySet<string> = new Set([
  "network_error",
  "invalid_response",
  "issue_outcome_unknown",
]);

function fail(code: string, message: string): VisualWorkflowNodeExecutionResult {
  return { ok: false, error: { code, message } };
}

/** The person who set up the step has no working account in the tracker, or left the workspace. */
function isWithoutAccount(tracker: VisualIssueTracker, code: string): boolean {
  return [
    `${tracker}_not_connected`,
    `${tracker}_pipes_needs_reauthorization`,
    `${tracker}_credentials_invalid`,
  ].includes(code);
}

function createIssueFailure(
  tracker: VisualIssueTracker,
  error: GoSvcClientError,
): VisualWorkflowNodeExecutionResult {
  const name = TRACKER_NAMES[tracker];
  if (isWithoutAccount(tracker, error.code)) {
    return fail(
      error.code,
      `${name} is not connected for the person who set up this step. They can connect it in Integrations, or someone else who has connected ${name} can add this step again.`,
    );
  }
  if (error.status === 403) {
    return fail(
      error.code,
      `The person who set up this step can no longer create ${name} issues from this workspace. Someone else who has connected ${name} can add this step again.`,
    );
  }
  // The issue may be there, so another try could make a second one.
  if (OUTCOME_UNKNOWN_CODES.has(error.code)) {
    return fail(
      "needs_attention",
      `The answer from ${name} did not arrive, so the issue may exist. Look in ${name} before you run this workflow again.`,
    );
  }
  return fail(error.code, error.message);
}

/** Creates an issue in Linear or Jira. Tried once: neither can tell a repeat from a new issue. */
export async function runCreateIssueAction(input: {
  organizationId: string;
  workosUserId?: string;
  signal?: AbortSignal;
  tracker: VisualIssueTracker | "";
  destination: string;
  title: string;
  description: string;
  priority: VisualIssuePriority | "";
}): Promise<VisualWorkflowNodeExecutionResult> {
  const { tracker, workosUserId, destination, title } = input;
  if (!tracker) {
    return fail("missing_issue_tracker", "Choose Linear or Jira for this step.");
  }
  if (!destination) {
    return fail(
      "missing_issue_destination",
      tracker === "linear" ? "Choose a Linear team." : "Choose a Jira project.",
    );
  }
  if (!title) return fail("missing_issue_title", "Give the issue a title.");
  if (!workosUserId) {
    return fail(
      `${tracker}_not_connected`,
      `Save the workflow while signed in, so that this step can use your ${TRACKER_NAMES[tracker]} account.`,
    );
  }

  try {
    const { issue } = await createGoSvcServerClient().devTools.createWorkflowIssue(
      tracker,
      {
        organizationId: input.organizationId,
        workosUserId,
        destination,
        title,
        description: input.description,
        priority: input.priority,
      },
      { signal: input.signal },
    );
    return { ok: true, output: { identifier: issue.identifier, url: issue.url } };
  } catch (error) {
    if (error instanceof GoSvcClientError) return createIssueFailure(tracker, error);
    throw error;
  }
}
