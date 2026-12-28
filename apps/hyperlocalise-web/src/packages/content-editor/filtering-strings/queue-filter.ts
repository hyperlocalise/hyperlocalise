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
  ProjectFileContentEditorQueueFilter,
  ProjectFileContentEditorQueueSort,
} from "@/lib/projects/content-editor/queue-filter-schema";

import type {
  ContentEditorQueueTargetStatus,
  ContentEditorSegment,
} from "@/packages/strings/describing-strings/string-types";

/**
 * The longest search the editor sends, in UTF-16 units as an input's `maxLength` counts them.
 * go-svc and the Hono schema accept 256 characters; a character is one or two units, so a search
 * within this many units is always within their limit.
 */
export const CONTENT_EDITOR_SEARCH_MAX_LENGTH = 256;

export type ContentEditorQueueFilter = ProjectFileContentEditorQueueFilter | "skipped" | "unsaved";
export type ContentEditorQueueSort = ProjectFileContentEditorQueueSort;

export type ContentEditorSegmentFilterInput = {
  status: ContentEditorSegment["status"];
  hasOpenIssues?: boolean;
  isHidden?: boolean;
  isDirty?: boolean;
};

export const contentEditorQueueFilterValues: ContentEditorQueueFilter[] = [
  "all",
  "untranslated",
  "needs_review",
  "reviewed",
  "source_review",
  "source_changed",
  "changed_since_sync",
  "unsaved",
  "qa_issues",
  "machine_translated",
  "origin",
  "translated_by",
  "with_comments",
  "has_issues",
  "skipped",
  "hidden",
  "not_hidden",
];

export const contentEditorQueueSortValues: ContentEditorQueueSort[] = [
  "file_order",
  "file_order_desc",
  "untranslated_first",
  "key_asc",
  "key_desc",
  "source_length_asc",
  "source_length_desc",
  "source_text_asc",
  "source_text_desc",
  "target_text_asc",
  "target_text_desc",
  "target_length_asc",
  "target_length_desc",
  "inline_tags_desc",
  "inline_tags_asc",
  "updated_desc",
  "updated_asc",
  "created_desc",
  "created_asc",
  "qa_issues_desc",
];

export function isServerQueueFilter(
  filter: ContentEditorQueueFilter,
): filter is ProjectFileContentEditorQueueFilter {
  return filter !== "skipped" && filter !== "unsaved";
}

/**
 * Whether the queue offers this filter for the file's provider. A native file has no provider,
 * which reaches here as null or, through optional chaining, undefined.
 */
export function isQueueFilterSupportedForProvider(
  filter: ContentEditorQueueFilter,
  providerKind: string | null | undefined,
) {
  if (filter === "hidden" || filter === "not_hidden" || filter === "qa_issues") {
    return providerKind == null || providerKind === "native" || providerKind === "crowdin";
  }

  if (filter === "has_issues") {
    return (
      providerKind === "crowdin" ||
      providerKind === "smartling" ||
      providerKind === "native" ||
      providerKind == null
    );
  }

  if (
    filter === "origin" ||
    filter === "translated_by" ||
    filter === "source_review" ||
    filter === "source_changed" ||
    filter === "changed_since_sync"
  ) {
    // Origin, authorship and source changes are recorded on native strings only.
    return providerKind === "native" || providerKind == null;
  }

  if (filter === "machine_translated" || filter === "with_comments") {
    return providerKind === "crowdin" || providerKind === "native" || providerKind == null;
  }

  if (
    (providerKind === "phrase" || providerKind === "lokalise" || providerKind === "smartling") &&
    (filter === "untranslated" || filter === "needs_review" || filter === "reviewed")
  ) {
    return false;
  }

  return true;
}

export function isQueueSortSupportedForProvider(
  sort: ContentEditorQueueSort,
  providerKind: string | null | undefined,
) {
  if (sort === "file_order") {
    return true;
  }

  if (sort === "untranslated_first") {
    return providerKind == null || providerKind === "native" || providerKind === "crowdin";
  }

  return providerKind == null || providerKind === "native";
}

export function resolveAvailableCatQueueFilters(
  providerKind: string | null | undefined,
): ContentEditorQueueFilter[] {
  return contentEditorQueueFilterValues.filter((filter) =>
    isQueueFilterSupportedForProvider(filter, providerKind),
  );
}

export function resolveAvailableCatQueueSorts(
  providerKind: string | null | undefined,
): ContentEditorQueueSort[] {
  return contentEditorQueueSortValues.filter((sort) =>
    isQueueSortSupportedForProvider(sort, providerKind),
  );
}

export function resolveVisibleQueueSegments(
  segments: ContentEditorSegment[],
  queueFilter: ContentEditorQueueFilter,
  usesServerQueueFilter: boolean,
) {
  if (usesServerQueueFilter && isServerQueueFilter(queueFilter)) {
    return segments;
  }

  return filterCatQueueSegments(segments, queueFilter);
}

export function orderCatQueueSegmentsSkippedLast<T>(
  segments: T[],
  queueSort: ContentEditorQueueSort,
  isSkipped: (segment: T) => boolean,
) {
  if (queueSort !== "untranslated_first") {
    return segments;
  }

  const rest: T[] = [];
  const skipped: T[] = [];
  for (const segment of segments) {
    if (isSkipped(segment)) {
      skipped.push(segment);
    } else {
      rest.push(segment);
    }
  }

  return [...rest, ...skipped];
}

/** Native projects' labels are their strings' tags, which `tag:` in the search box filters by. */
export function isQueueTagSearchEnabled(providerKind: string | null | undefined) {
  return providerKind == null || providerKind === "native";
}

export function findSegmentIdByKeyOrIdInQueue(
  segments: Pick<ContentEditorSegment, "id" | "key">[],
  segmentIdOrKey: string,
) {
  const match = segments.find(
    (segment) => segment.id === segmentIdOrKey || segment.key === segmentIdOrKey,
  );

  return match?.id ?? null;
}

export function findSegmentIdByKeyOrId(segments: ContentEditorSegment[], segmentIdOrKey: string) {
  return findSegmentIdByKeyOrIdInQueue(segments, segmentIdOrKey);
}

export function isOpenIssueStatus(status: string | null | undefined) {
  return status === "open" || status === "unresolved" || status === "in_progress";
}

export function segmentHasOpenIssues(segment: ContentEditorSegment) {
  if (segment.hasOpenIssues) {
    return true;
  }

  return (
    segment.comments?.some(
      (comment) => comment.type === "issue" && isOpenIssueStatus(comment.status),
    ) ?? false
  );
}

export function segmentHasOpenIssuesFromInput(input: ContentEditorSegmentFilterInput) {
  if (input.hasOpenIssues) {
    return true;
  }

  return false;
}

export function segmentMatchesQueueFilterFromInput(
  input: ContentEditorSegmentFilterInput,
  filter: ContentEditorQueueFilter,
) {
  switch (filter) {
    case "all":
      return true;
    case "untranslated":
      // Hidden TMS strings are not translator queue work.
      return input.status === "pending" && !input.isHidden;
    case "needs_review":
      return input.status === "needs_review" && !segmentHasOpenIssuesFromInput(input);
    case "reviewed":
      return input.status === "reviewed";
    case "unsaved":
      return Boolean(input.isDirty);
    case "has_issues":
      return segmentHasOpenIssuesFromInput(input);
    case "skipped":
      return input.status === "skipped";
    case "hidden":
      return Boolean(input.isHidden);
    case "not_hidden":
      return !input.isHidden;
    case "qa_issues":
    case "machine_translated":
    case "origin":
    case "translated_by":
    case "with_comments":
    case "source_review":
    case "source_changed":
    case "changed_since_sync":
      // The server (Crowdin CroQL or the latest native QA scan) is the source of truth;
      // keep locally overridden rows visible.
      return true;
    default:
      return true;
  }
}

export function segmentMatchesQueueFilter(
  segment: ContentEditorSegment,
  filter: ContentEditorQueueFilter,
) {
  return segmentMatchesQueueFilterFromInput(
    {
      status: segment.status,
      hasOpenIssues: segmentHasOpenIssues(segment),
      isHidden: segment.isHidden,
    },
    filter,
  );
}

export function filterCatQueueSegments(
  segments: ContentEditorSegment[],
  filter: ContentEditorQueueFilter,
) {
  if (filter === "all") {
    return segments;
  }

  return segments.filter((segment) => segmentMatchesQueueFilter(segment, filter));
}

export function resolveSelectedSegmentId(
  segments: ContentEditorSegment[],
  preferredSegmentIdOrKey: string | null | undefined,
  fallbackSegmentId: string,
) {
  if (!preferredSegmentIdOrKey) {
    return fallbackSegmentId;
  }

  return findSegmentIdByKeyOrId(segments, preferredSegmentIdOrKey) ?? fallbackSegmentId;
}

/**
 * The editor status of a row whose translation has not loaded, from what its queue page said,
 * as `segmentStatusFromTarget` reads a loaded translation: approved is reviewed, a translation or
 * an open issue needs review, and anything else is untranslated.
 */
export function statusFromQueueTargetStatus(
  targetStatus: ContentEditorQueueTargetStatus,
  hasOpenIssues: boolean,
): ContentEditorSegment["status"] {
  if (targetStatus === "approved") return "reviewed";
  if (hasOpenIssues || targetStatus === "translated") return "needs_review";
  return "pending";
}
