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
import type { IssueAgentReplyEventData } from "@/lib/workflow/types";

export async function runIssueAgentReplyStep(event: IssueAgentReplyEventData) {
  "use step";
  const { issueAgentReplyService } =
    await import("@/lib/projects/issue-sheet/issue-agent-reply-service");
  return issueAgentReplyService.run(event);
}
// A second try would find the reply already claimed. People retry from the query instead.
runIssueAgentReplyStep.maxRetries = 0;

export async function failIssueAgentReplyStep(event: IssueAgentReplyEventData) {
  "use step";
  const { issueAgentReplyService } =
    await import("@/lib/projects/issue-sheet/issue-agent-reply-service");
  await issueAgentReplyService.fail(event, "agent_failed");
  return { status: "failed" as const, errorCode: "agent_failed" };
}
