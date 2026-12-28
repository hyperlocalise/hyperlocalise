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
import type { ActivityLogItem } from "@/packages/workspace/following-activity/activity-log-list";

/** How a string's activity entry is shown: its colour, icon and label follow from this. */
export type SegmentActivityKind =
  | "approval"
  | "send_back"
  | "qa_override"
  | "lock"
  | "visibility"
  | "edit"
  | "comment"
  | "qa"
  | "other";

export type SegmentActivityFilter = "all" | "approvals" | "edits" | "comments";

export const SEGMENT_ACTIVITY_FILTERS: readonly SegmentActivityFilter[] = [
  "all",
  "approvals",
  "edits",
  "comments",
];

/** go-svc writes "approved"; older events and the editor's own status say "reviewed". */
const APPROVED_STATUSES: ReadonlySet<string> = new Set(["approved", "reviewed"]);

function isApprovedStatus(item: ActivityLogItem): boolean {
  const status = payloadString(item, "nextStatus");
  return status !== null && APPROVED_STATUSES.has(status);
}

function payloadString(item: ActivityLogItem, key: string): string | null {
  const value = item.payload[key];
  return typeof value === "string" && value !== "" ? value : null;
}

export function classifySegmentActivity(item: ActivityLogItem): SegmentActivityKind {
  switch (item.eventType) {
    case "string_segment_approved":
      return "approval";
    case "string_segment_status_changed":
      return isApprovedStatus(item) ? "approval" : "send_back";
    case "string_segment_translation_updated":
      if (isApprovedStatus(item)) {
        return "approval";
      }
      return item.payload.qaOverridden === true ? "qa_override" : "edit";
    case "string_segment_locked":
    case "string_segment_unlocked":
      return "lock";
    case "string_segment_hidden":
    case "string_segment_unhidden":
      return "visibility";
    case "string_segment_commented":
    case "string_segment_comments_deleted":
      return "comment";
    case "string_segment_qa_finding_ignored":
    case "string_segment_qa_finding_reopened":
    case "string_segment_qa_error_marked":
    case "string_segment_qa_error_removed":
    case "string_segment_qa_finding_reclassified":
      return "qa";
    default:
      return "other";
  }
}

/** True for entries that change the translation text. */
export function isSegmentActivityEdit(kind: SegmentActivityKind): boolean {
  return kind === "edit" || kind === "qa_override";
}

/** Revision that a translation update wrote, if the entry names one. */
export function segmentActivityRevisionId(item: ActivityLogItem): string | null {
  return payloadString(item, "revisionId");
}
