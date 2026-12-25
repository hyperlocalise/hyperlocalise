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

export function buildIssueCatHref(
  organizationSlug: string,
  projectId: string,
  issue: Pick<IssueDetailIssue, "sourcePath" | "targetLocale" | "segmentId">,
) {
  if (!issue.sourcePath || !issue.targetLocale) {
    return null;
  }
  const params = new URLSearchParams({
    sourcePath: issue.sourcePath,
    locale: issue.targetLocale,
  });
  if (issue.segmentId) {
    params.set("segment", issue.segmentId);
  }
  return `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/files/content-editor?${params.toString()}`;
}

export function isHttpOrHttpsUrl(url: string) {
  try {
    const protocol = new URL(url).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export function isExternalHttpUrl(url: string) {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const parsed = new URL(url);
    return isHttpOrHttpsUrl(url) && parsed.origin !== window.location.origin;
  } catch {
    return false;
  }
}

export type IssueDetailHrefScope = "organization" | "project";

export function buildIssueDetailHref({
  organizationSlug,
  projectId,
  issueId,
  scope = "project",
}: {
  organizationSlug: string;
  projectId?: string;
  issueId: string;
  scope?: IssueDetailHrefScope;
}) {
  if (scope === "organization" || !projectId) {
    return `/org/${encodeURIComponent(organizationSlug)}/issues/${encodeURIComponent(issueId)}`;
  }

  return `/org/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/issue-sheet/${encodeURIComponent(issueId)}`;
}

export function buildIssueListHref({
  organizationSlug,
  projectId,
  scope = "project",
}: {
  organizationSlug: string;
  projectId?: string;
  scope?: IssueDetailHrefScope;
}) {
  if (scope === "organization" || !projectId) {
    return `/org/${encodeURIComponent(organizationSlug)}/issues`;
  }

  return `/org/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/issue-sheet`;
}

const ISSUE_BREADCRUMB_TITLE_MAX_LENGTH = 72;

export function truncateIssueTitleForBreadcrumb(
  title: string,
  maxLength = ISSUE_BREADCRUMB_TITLE_MAX_LENGTH,
) {
  const trimmed = title.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

export function issueSheetApiPath(organizationSlug: string, projectId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/issue-sheet`;
}
