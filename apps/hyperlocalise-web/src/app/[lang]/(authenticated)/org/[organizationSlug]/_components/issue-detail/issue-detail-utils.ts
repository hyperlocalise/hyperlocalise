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
import type { IssueDetailIssue } from "@/packages/queries/answering-queries/issue-detail";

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
