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
import { buildPlanUsageHref } from "@/lib/billing/plan-usage";
import type { IssueNotificationPayload } from "@/lib/database/schema/issue-sheet";

/**
 * Where to act on an update about a whole project or the workspace: the project, the plan's usage,
 * the webhooks, the UX audit, or the sync that failed. Null for every other type.
 */
export function workspaceUpdatePath(
  organizationSlug: string,
  {
    type,
    projectId,
    payload: { contentSyncId },
  }: {
    type: string;
    projectId: string;
    payload: Pick<IssueNotificationPayload, "contentSyncId">;
  },
): string | null {
  const workspace = `/org/${encodeURIComponent(organizationSlug)}`;
  switch (type) {
    case "ai_credit_low":
    case "ai_credit_used_up":
      return buildPlanUsageHref(organizationSlug);
    case "webhook_stopped":
      return `${workspace}/settings/webhooks`;
    case "ux_audit_changed":
      return `${workspace}/ux-audit`;
  }
  if (!projectId) return null;
  const project = `${workspace}/projects/${encodeURIComponent(projectId)}`;
  switch (type) {
    case "project_due_soon":
    case "project_overdue":
      return project;
    case "content_sync_failed":
      return contentSyncId ? `${project}/sync/${encodeURIComponent(contentSyncId)}` : null;
    default:
      return null;
  }
}
