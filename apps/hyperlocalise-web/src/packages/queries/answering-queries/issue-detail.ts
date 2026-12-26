"use client";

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
export type IssueDetailIssue = {
  id: string;
  identifier: string;
  number?: number;
  title: string;
  description: string;
  issueType: string;
  status: string;
  targetLocale: string | null;
  sourcePath: string | null;
  segmentId: string | null;
  translationKeyId: string | null;
  linkedCommentId: string | null;
  linkedAgentRunId: string | null;
  linkKind: string | null;
  linkLabel: string | null;
  linkUrl: string | null;
  // Which static issue template (if any) prefilled this issue at creation. Provenance only, may
  // reference a template key that no longer exists — render through issueSheetTemplateLabel,
  // which falls back to a formatted version of the raw key.
  templateKey: string | null;
  assigneeUserId: string | null;
  reporter: string | null;
  assignee: string | null;
  key: string | null;
  sourceText: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  values: Record<string, unknown>;
  isWatching: boolean;
  /** False when the person may read the query but not change it. */
  canEdit?: boolean;
};

export function isIssueDetailIssue(value: unknown): value is IssueDetailIssue {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    "assigneeUserId" in value &&
    "assignee" in value &&
    "isWatching" in value
  );
}
