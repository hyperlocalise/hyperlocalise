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
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

const WHOLE_FILE_ASSET_KINDS = new Set(["image_file", "video_file"]);
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export type WholeFileQueueSubject = {
  contentKind: string;
  hasTarget: boolean;
  approvalStatus?: string | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

function wholeFileStringTypeMatches(contentKind: string, stringType: string | undefined) {
  if (!stringType) {
    return true;
  }
  if (stringType === "asset") {
    return WHOLE_FILE_ASSET_KINDS.has(contentKind);
  }
  return false;
}

function wholeFileTranslationMatches(hasTarget: boolean, translationStatus: string | undefined) {
  if (!translationStatus) {
    return true;
  }
  if (translationStatus === "untranslated") {
    return !hasTarget;
  }
  // The editor shows a whole file in one language, so it cannot tell how far other languages are.
  if (translationStatus === "partially_translated") {
    return false;
  }
  return hasTarget;
}

function wholeFileApprovalMatches(
  hasTarget: boolean,
  approvalStatus: string | null | undefined,
  filterStatus: string | undefined,
) {
  if (!filterStatus) {
    return true;
  }
  if (filterStatus === "approved") {
    return approvalStatus === "approved";
  }
  if (filterStatus === "partially_approved") {
    return false;
  }
  return hasTarget && approvalStatus !== "approved";
}

function utcDayStart(date: string) {
  return Date.parse(`${date}T00:00:00.000Z`);
}

function wholeFileDateMatches(at: Date | null | undefined, from?: string, to?: string) {
  if (!from && !to) {
    return true;
  }
  if (!at || Number.isNaN(at.getTime())) {
    return false;
  }
  const timestamp = at.getTime();
  if (from && timestamp < utcDayStart(from)) {
    return false;
  }
  if (to && timestamp >= utcDayStart(to) + MILLISECONDS_PER_DAY) {
    return false;
  }
  return true;
}

export function wholeFileMatchesAdvancedQueueFilter(
  subject: WholeFileQueueSubject,
  filter: ContentEditorAdvancedQueueFilter | null | undefined,
) {
  if (!filter) {
    return true;
  }
  // A task's strings are never whole files.
  if (filter.jobId) {
    return false;
  }
  const fields: { on: unknown; matches: boolean }[] = [
    {
      on: filter.stringType,
      matches: wholeFileStringTypeMatches(subject.contentKind, filter.stringType),
    },
    // A whole file is neither text that repeats nor a number, and has no tags.
    { on: filter.repetitions, matches: filter.repetitions === "not_repeated" },
    { on: filter.numbers, matches: filter.numbers === "not_only" },
    { on: filter.inlineTags, matches: filter.inlineTags === "without" },
    // Memory matches fill strings.
    { on: filter.memoryMatchFrom || filter.memoryMatchTo, matches: false },
    {
      on: filter.translationStatus,
      matches: wholeFileTranslationMatches(subject.hasTarget, filter.translationStatus),
    },
    {
      on: filter.approvalStatus,
      matches: wholeFileApprovalMatches(
        subject.hasTarget,
        subject.approvalStatus,
        filter.approvalStatus,
      ),
    },
    {
      on: filter.qaIssues || filter.qaIssueType,
      matches: filter.qaIssues === "without" && !filter.qaIssueType,
    },
    // Queries, authors and origins are kept for strings.
    { on: filter.queries, matches: false },
    { on: filter.translatedBy, matches: false },
    { on: filter.origin, matches: false },
    { on: filter.machineTranslated, matches: false },
    { on: filter.comments, matches: filter.comments === "without" },
    { on: filter.commentText, matches: false },
    // A whole file has no strings to bind to a screenshot.
    { on: filter.screenshots, matches: filter.screenshots === "without" },
    { on: filter.visibility, matches: filter.visibility === "visible" },
    { on: filter.withoutLabels, matches: true },
    { on: filter.includeLabelIds?.length, matches: false },
    { on: filter.excludeLabelIds?.length, matches: false },
    {
      on: filter.addedFrom || filter.addedTo,
      matches: wholeFileDateMatches(subject.createdAt, filter.addedFrom, filter.addedTo),
    },
    {
      on: filter.updatedFrom || filter.updatedTo,
      matches: wholeFileDateMatches(subject.updatedAt, filter.updatedFrom, filter.updatedTo),
    },
  ].filter(({ on }) => on);
  if (filter.match === "any" && fields.length > 0) {
    return fields.some(({ matches }) => matches);
  }
  return fields.every(({ matches }) => matches);
}
