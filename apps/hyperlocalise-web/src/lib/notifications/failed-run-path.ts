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
import type { IssueNotificationPayload } from "@/lib/database/schema/issue-sheet";
import {
  AUTOMATION_RUN_QUERY,
  buildAutomationsDetailHref,
} from "@/lib/navigation/workspace-automation-editor-tab";

/** The run a `run_failed` notification is about, in the history of its workflow or automation. */
export function failedRunPath(
  organizationSlug: string,
  { visualWorkflowId, automationId, runId }: IssueNotificationPayload,
): string | null {
  if (visualWorkflowId) {
    const query = runId ? `?${AUTOMATION_RUN_QUERY}=${encodeURIComponent(runId)}` : "";
    return `/org/${encodeURIComponent(organizationSlug)}/automations/visual-workflows/${encodeURIComponent(visualWorkflowId)}${query}`;
  }
  if (automationId) {
    return buildAutomationsDetailHref(organizationSlug, { automationId, tab: "history", runId });
  }
  return null;
}
