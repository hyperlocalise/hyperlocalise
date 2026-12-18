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
import type { ActivityLogItem } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-log-list";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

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

/** An edit this long after the last approval counts as made after it, not as part of it. */
const EDITED_AFTER_APPROVAL_GRACE_MS = 1000;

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

export function matchesSegmentActivityFilter(
  kind: SegmentActivityKind,
  filter: SegmentActivityFilter,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "approvals":
      return kind === "approval" || kind === "send_back";
    case "edits":
      return isSegmentActivityEdit(kind);
    case "comments":
      return kind === "comment";
    default:
      return assertNever(filter);
  }
}

export type SegmentActivityStatusSummary =
  | { kind: "approved"; item: ActivityLogItem }
  | { kind: "needs_review"; item: ActivityLogItem }
  | { kind: "edited"; item: ActivityLogItem };

export type SegmentActivitySummary = {
  status: SegmentActivityStatusSummary | null;
  /** Edits made after the latest approval, the ones a reviewer most needs to catch. */
  editedAfterApprovalIds: ReadonlySet<string>;
};

/** Reads the current status off a string's activity, newest entry first. */
export function summarizeSegmentActivity(
  items: readonly ActivityLogItem[],
): SegmentActivitySummary {
  const latestDecision = items.find((item) => {
    const kind = classifySegmentActivity(item);
    return kind === "approval" || kind === "send_back";
  });
  const editedAfterApprovalIds = new Set<string>();
  const decisionKind = latestDecision ? classifySegmentActivity(latestDecision) : null;

  if (latestDecision && decisionKind === "approval") {
    const approvedAt = Date.parse(latestDecision.createdAt);
    for (const item of items) {
      if (item === latestDecision) {
        break;
      }
      if (
        isSegmentActivityEdit(classifySegmentActivity(item)) &&
        Date.parse(item.createdAt) - approvedAt > EDITED_AFTER_APPROVAL_GRACE_MS
      ) {
        editedAfterApprovalIds.add(item.id);
      }
    }
  }

  const latestEdit = items.find((item) => isSegmentActivityEdit(classifySegmentActivity(item)));
  let status: SegmentActivityStatusSummary | null = null;
  if (latestDecision && decisionKind === "approval") {
    status = { kind: "approved", item: latestDecision };
  } else if (latestDecision) {
    status = { kind: "needs_review", item: latestDecision };
  } else if (latestEdit) {
    status = { kind: "edited", item: latestEdit };
  }

  return { status, editedAfterApprovalIds };
}

/**
 * Before and after text of a translation update, read from the string's revisions
 * (newest first). Null when the revision is not among those loaded.
 */
export function segmentActivityRevisionChange(
  item: ActivityLogItem,
  revisions: readonly { id: string; text: string }[],
  /** False while older revisions are not loaded, so the oldest loaded one has no known parent. */
  complete: boolean,
): { before: string; after: string } | null {
  const revisionId = payloadString(item, "revisionId");
  if (!revisionId) {
    return null;
  }
  const index = revisions.findIndex((revision) => revision.id === revisionId);
  if (index < 0 || (index === revisions.length - 1 && !complete)) {
    return null;
  }
  return { before: revisions[index + 1]?.text ?? "", after: revisions[index].text };
}

/** Revision that a translation update wrote, if the entry names one. */
export function segmentActivityRevisionId(item: ActivityLogItem): string | null {
  return payloadString(item, "revisionId");
}
