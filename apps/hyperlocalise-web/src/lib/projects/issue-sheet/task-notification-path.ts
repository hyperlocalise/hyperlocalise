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
import type {
  IssueNotificationPayload,
  IssueNotificationType,
} from "@/lib/database/schema/issue-sheet";

/** The notifications about one string of a task. */
const STRING_TYPES: ReadonlySet<string> = new Set([
  "query_answered",
  "sent_back",
  "comment",
  "comment_resolved",
  "mentioned",
]);

/**
 * The page a notification about a task opens: the task, or for an answered query, a string sent back
 * and a comment on a string that string, in the task's editor, and for changed source text those
 * strings. That is where someone who has only the
 * task reads the answer or fixes the string.
 */
export function taskNotificationPath(input: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  type: IssueNotificationType | (string & {});
  payload: Pick<IssueNotificationPayload, "translationKeyId" | "targetLocale">;
}): string {
  const { organizationSlug, projectId, jobId, type, payload } = input;
  const taskPath = `/org/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}`;
  if (type === "source_changed") {
    const params = new URLSearchParams({ queueFilter: "source_changed" });
    if (payload.targetLocale) {
      params.set("targetLocale", payload.targetLocale);
    }
    return `${taskPath}/strings?${params.toString()}`;
  }
  if (!STRING_TYPES.has(type) || !payload.translationKeyId) {
    return taskPath;
  }
  // Every status: a task opens on the strings left to do, which may no longer hold this one.
  const params = new URLSearchParams({ segment: payload.translationKeyId, queueFilter: "all" });
  if (payload.targetLocale) {
    params.set("targetLocale", payload.targetLocale);
  }
  return `${taskPath}/strings?${params.toString()}`;
}
