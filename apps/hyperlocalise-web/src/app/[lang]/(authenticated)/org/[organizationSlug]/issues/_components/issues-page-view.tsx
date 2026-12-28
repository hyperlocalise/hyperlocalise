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

import { IssueListEmpty } from "@/packages/queries/tracking-queries/issue-list-empty";
import type { IssueGroupedListItem } from "@/packages/queries/tracking-queries/issue-grouped-list";
import type { IssueMenuEditing } from "@/packages/queries/tracking-queries/issue-row-menu";
import { WorkspaceIssueGroupedList } from "../../_components/workspace-issue-grouped-list";
import { PageHeaderTitle } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import type { NothingFoundSearch } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";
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
  key?: string | null;
  segmentId?: string | null;
  translationKeyId?: string | null;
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
  editing,
  activeStatus,
  nothingFound,
  locales,
  canEditIssues = false,
  selectionEnabled = false,
  isIssueSelected,
  selectionDisabled = false,
  disableInlineEdits = false,
  onIssueSelectionChange,
  newIssueId,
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
  /** What the menu of a query can change. */
  editing?: (issue: IssueGroupedListItem) => IssueMenuEditing;
  activeStatus?: string;
  /** A view, search or filter narrows the list. */
  nothingFound?: NothingFoundSearch | null;
  /** The languages of the workspace, for the picture when there are no queries. */
  locales?: readonly string[];
  canEditIssues?: boolean;
  selectionEnabled?: boolean;
  isIssueSelected?: (issue: OrganizationIssue) => boolean;
  selectionDisabled?: boolean;
  disableInlineEdits?: boolean;
  onIssueSelectionChange?: (issue: OrganizationIssue, checked: boolean) => void;
  /** The query just created here, which flashes once. */
  newIssueId?: string | null;
  onLoadMore: () => void;
  onIssueRowClick: (issue: OrganizationIssue) => void;
}) {
  const intl = useIntl();

  return (
    <PageShell data-testid="page-issues">
      <PageHeaderTitle visibility="shell">
        {intl.formatMessage(issuesPageViewMessages.pageTitle)}
      </PageHeaderTitle>

      {filterBar}

      <SearchMatchProvider matcher={wordsMatcher(nothingFound?.query ?? "")}>
        <WorkspaceIssueGroupedList
          organizationSlug={organizationSlug}
          issues={issues}
          editing={editing}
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
          newIssueId={newIssueId}
          onIssueActivate={onIssueRowClick}
          loadMoreLabel={<FormattedMessage {...issuesPageViewMessages.loadMore} />}
          loadingMoreLabel={<FormattedMessage {...issuesPageViewMessages.loadingMore} />}
          empty={<IssueListEmpty nothingFound={nothingFound} locales={locales} />}
          error={<FormattedMessage {...issuesPageViewMessages.loadError} />}
        />
      </SearchMatchProvider>

      {canEditIssues ? bulkActionBar : null}
    </PageShell>
  );
}
