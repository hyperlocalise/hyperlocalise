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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { IssueListEmpty } from "../../_components/issue-list-empty";
import { IssueGroupedList } from "../../_components/issue-grouped-list";
import { PageHeaderTitle } from "@/components/ui/page-header";
import { WorkspacePageShell } from "../../_components/workspace-resource-shared";
import { issuesPageViewMessages } from "./issues-page-view.messages";

export const ISSUES_PAGE_SIZE = 50;

export type OrganizationIssue = {
  id: string;
  identifier: string;
  projectId: string;
  projectName: string;
  title: string;
  description: string;
  issueType: string;
  status: string;
  targetLocale: string | null;
  sourcePath: string | null;
  linkKind: string | null;
  linkLabel: string | null;
  linkUrl: string | null;
  reporter: string | null;
  assignee: string | null;
  assigneeUserId: string | null;
  createdAt: string;
  updatedAt: string;
  priority?: string | null;
};

export function IssuesPageView({
  organizationSlug,
  issues,
  summary,
  isLoading,
  isError,
  isFetchingMore,
  hasMore,
  filterBar,
  bulkActionBar,
  activeStatus,
  isFiltered = false,
  canEditIssues = false,
  selectionEnabled = false,
  isIssueSelected,
  selectionDisabled = false,
  disableInlineEdits = false,
  onIssueSelectionChange,
  onLoadMore,
  onIssueRowClick,
}: {
  organizationSlug: string;
  issues: OrganizationIssue[];
  summary?: {
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    wontFix: number;
  };
  isLoading: boolean;
  isError: boolean;
  isFetchingMore: boolean;
  hasMore: boolean;
  filterBar: ReactNode;
  bulkActionBar?: ReactNode;
  activeStatus?: string;
  /** A view, search or filter narrows the list. */
  isFiltered?: boolean;
  canEditIssues?: boolean;
  selectionEnabled?: boolean;
  isIssueSelected?: (issue: OrganizationIssue) => boolean;
  selectionDisabled?: boolean;
  disableInlineEdits?: boolean;
  onIssueSelectionChange?: (issue: OrganizationIssue, checked: boolean) => void;
  onLoadMore: () => void;
  onIssueRowClick: (issue: OrganizationIssue) => void;
}) {
  const intl = useIntl();

  return (
    <WorkspacePageShell data-testid="page-issues">
      <PageHeaderTitle visibility="shell">
        {intl.formatMessage(issuesPageViewMessages.pageTitle)}
      </PageHeaderTitle>

      {filterBar}

      {canEditIssues ? bulkActionBar : null}

      <IssueGroupedList
        organizationSlug={organizationSlug}
        issues={issues}
        summary={summary}
        activeStatus={activeStatus}
        showProject
        detailScope="organization"
        isLoading={isLoading}
        isError={isError}
        isFetchingMore={isFetchingMore}
        hasMore={hasMore}
        onLoadMore={onLoadMore}
        selectionEnabled={selectionEnabled}
        isIssueSelected={isIssueSelected}
        selectionDisabled={selectionDisabled}
        disableInlineEdits={disableInlineEdits}
        onIssueSelectionChange={onIssueSelectionChange}
        onIssueActivate={onIssueRowClick}
        loadMoreLabel={<FormattedMessage {...issuesPageViewMessages.loadMore} />}
        loadingMoreLabel={<FormattedMessage {...issuesPageViewMessages.loadingMore} />}
        empty={<IssueListEmpty isFiltered={isFiltered} />}
        error={<FormattedMessage {...issuesPageViewMessages.loadError} />}
      />
    </WorkspacePageShell>
  );
}
