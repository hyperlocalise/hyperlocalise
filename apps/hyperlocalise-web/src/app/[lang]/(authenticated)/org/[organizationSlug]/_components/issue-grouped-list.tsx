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
import { createElement, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { CaretDownIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";
import { RelativeTime } from "@/components/ui/relative-time";

import { IssueAssigneeTableCell } from "./issue-detail/issue-assignee-table-cell";
import { IssuePriorityIcon } from "./issue-detail/issue-priority-icon";
import { IssueStatusIcon } from "./issue-detail/issue-status-icon";
import {
  buildIssueDetailHref,
  issueStatusLabel,
  type IssueDetailHrefScope,
} from "./issue-detail/issue-detail-utils";
import {
  groupIssuesByStatus,
  type IssueListSummaryCounts,
  type IssueListStatus,
} from "./issue-list-group";
import { issueGroupedListMessages as messages } from "./issue-grouped-list.messages";

export type IssueGroupedListItem = {
  id: string;
  identifier: string;
  projectId: string;
  title: string;
  status: string;
  targetLocale: string | null;
  assignee: string | null;
  assigneeUserId: string | null;
  updatedAt: string;
  priority?: string | null;
  projectName?: string;
};

function IssueRowSkeleton() {
  return (
    <Box display="flex" alignY="center" spacing="1.5u" paddingX="1.5u" paddingY="1.25u">
      <Skeleton shape="round" size={5} />
      <Skeleton height={4} width={64} maxWidth="1/2" />
      <Skeleton height={4} width={16} align="end" />
      <Skeleton shape="round" size={6} />
      <Skeleton height={4} width={10} />
    </Box>
  );
}

function StatusGroupHeader({
  status,
  count,
  collapsed,
  onToggle,
}: {
  status: IssueListStatus;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const intl = useIntl();
  const label = issueStatusLabel(intl, status);
  const chevron = collapsed ? ArrowRightIcon : CaretDownIcon;

  return (
    <button
      type="button"
      className="flex h-8 w-full items-center gap-2 bg-muted-faint px-3 text-start text-xs font-medium text-foreground hover:bg-accent-muted"
      aria-expanded={!collapsed}
      aria-label={intl.formatMessage(
        collapsed ? messages.expandGroupAria : messages.collapseGroupAria,
        {
          status: label,
        },
      )}
      onClick={onToggle}
    >
      {createElement(chevron, { className: "size-3 text-muted-foreground" })}
      <IssueStatusIcon status={status} className="size-3.5" />
      <Text tagName="span" size="inherit">
        {label}
      </Text>
      <Text tagName="span" weight="regular" tone="subtle" numeric="tabular" size="inherit">
        {count}
      </Text>
    </button>
  );
}

export function IssueListRow({
  organizationSlug,
  issue,
  showProject,
  detailScope = "project",
  onActivate,
  onActivateKeyDown,
  selectionEnabled = false,
  selected = false,
  selectionDisabled = false,
  disableInlineEdits = false,
  onSelectionChange,
}: {
  organizationSlug: string;
  issue: IssueGroupedListItem;
  showProject?: boolean;
  detailScope?: IssueDetailHrefScope;
  onActivate: (issue: IssueGroupedListItem) => void;
  onActivateKeyDown: (event: KeyboardEvent<HTMLDivElement>, issue: IssueGroupedListItem) => void;
  selectionEnabled?: boolean;
  selected?: boolean;
  selectionDisabled?: boolean;
  disableInlineEdits?: boolean;
  onSelectionChange?: (issue: IssueGroupedListItem, checked: boolean) => void;
}) {
  const intl = useIntl();
  const emptyValue = intl.formatMessage(messages.emptyValue);
  const stopPropagation = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
  };

  return (
    <div className="flex h-9 items-center gap-2.5 border-t border-border-faint px-3 text-sm first:border-t-0 hover:bg-accent-muted">
      {selectionEnabled ? (
        <Checkbox
          checked={selected}
          disabled={selectionDisabled}
          aria-label={intl.formatMessage(messages.rowSelectAria, { title: issue.title })}
          onCheckedChange={(checked) => onSelectionChange?.(issue, checked === true)}
          onClick={stopPropagation}
        />
      ) : null}
      <div
        role="button"
        tabIndex={0}
        className="-mx-1 flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch rounded-sm px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={() => onActivate(issue)}
        onKeyDown={(event) => onActivateKeyDown(event, issue)}
      >
        <IssuePriorityIcon priority={issue.priority} size="sm" className="shrink-0" />
        <Box minWidth="0" flexSize="grow" overflow="hidden">
          <Link
            href={buildIssueDetailHref({
              organizationSlug,
              projectId: issue.projectId,
              issueId: issue.identifier,
              scope: detailScope,
            })}
            className="block truncate text-foreground hover:underline"
            onClick={stopPropagation}
            onKeyDown={stopPropagation}
          >
            <span className="me-2 font-mono text-xs text-muted-foreground tabular-nums">
              {issue.identifier}
            </span>
            {issue.title}
          </Link>
        </Box>
        <Box display="flex" flexSize="fixed" alignY="center" spacing="1.5u">
          {showProject && issue.projectName ? (
            <Link
              href={`/org/${organizationSlug}/projects/${encodeURIComponent(issue.projectId)}`}
              className="hidden max-w-[7rem] min-w-0 truncate text-muted-foreground hover:text-foreground hover:underline md:inline"
              onClick={stopPropagation}
              onKeyDown={stopPropagation}
            >
              {issue.projectName}
            </Link>
          ) : null}
          <span className="hidden w-14 shrink-0 truncate text-muted-foreground sm:inline">
            {issue.targetLocale ?? emptyValue}
          </span>
          <Box onClick={stopPropagation} onKeyDown={stopPropagation}>
            <IssueAssigneeTableCell
              organizationSlug={organizationSlug}
              projectId={issue.projectId}
              issueId={issue.identifier}
              assigneeUserId={issue.assigneeUserId}
              assigneeLabel={issue.assignee}
              disabled={disableInlineEdits}
            />
          </Box>
          <span className="min-w-[4.75rem] shrink-0 text-end text-muted-foreground tabular-nums">
            <RelativeTime value={issue.updatedAt} format="compact" />
          </span>
        </Box>
      </div>
    </div>
  );
}

export function IssueGroupedList<T extends IssueGroupedListItem>({
  organizationSlug,
  issues,
  summary,
  activeStatus,
  showProject,
  detailScope = "project",
  isLoading,
  isError,
  isFetchingMore,
  hasMore,
  empty,
  error,
  loadMoreLabel,
  loadingMoreLabel,
  onLoadMore,
  onIssueActivate,
  className,
  selectionEnabled = false,
  isIssueSelected,
  selectionDisabled = false,
  disableInlineEdits = false,
  onIssueSelectionChange,
}: {
  organizationSlug: string;
  issues: T[];
  summary?: IssueListSummaryCounts;
  activeStatus?: string;
  showProject?: boolean;
  detailScope?: IssueDetailHrefScope;
  isLoading: boolean;
  isError: boolean;
  isFetchingMore?: boolean;
  hasMore?: boolean;
  empty: ReactNode;
  error: ReactNode;
  loadMoreLabel?: ReactNode;
  loadingMoreLabel?: ReactNode;
  onLoadMore?: () => void;
  onIssueActivate: (issue: T) => void;
  className?: string;
  selectionEnabled?: boolean;
  isIssueSelected?: (issue: T) => boolean;
  selectionDisabled?: boolean;
  disableInlineEdits?: boolean;
  onIssueSelectionChange?: (issue: T, checked: boolean) => void;
}) {
  const intl = useIntl();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const groups = groupIssuesByStatus(issues, { activeStatus, hasMore, summary });
  // Only a single-status filter hides headers. Do not use groups.length —
  // pagination may have loaded only one status so far while summary spans more.
  const hideHeaders = Boolean(activeStatus);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, issue: T) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onIssueActivate(issue);
    }
  };

  if (isLoading) {
    return (
      <div
        className={cn("overflow-hidden rounded-xl border bg-card", className)}
        aria-busy="true"
        aria-label={intl.formatMessage(messages.loadingAria)}
      >
        <Box
          display="flex"
          alignY="center"
          spacing="1u"
          border="bottom"
          paddingX="1.5u"
          paddingY="1u"
        >
          <Skeleton shape="round" size={4} />
          <Skeleton height={4} width={24} />
        </Box>
        {Array.from({ length: 5 }).map((_, index) => (
          <IssueRowSkeleton key={index} />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div
        className={cn(
          "rounded-xl border bg-card px-4 py-10 text-center text-muted-foreground",
          className,
        )}
      >
        {error}
      </div>
    );
  }

  if (issues.length === 0) {
    return (
      <div className={cn("rounded-xl border bg-card px-4 py-12 text-center", className)}>
        {empty}
      </div>
    );
  }

  return (
    <Rows spacing="2u">
      <div className={cn("overflow-hidden rounded-xl border bg-card", className)}>
        {groups.map((group, groupIndex) => {
          // When headers are hidden there is no expand control, so never keep
          // a previously collapsed section empty.
          const isCollapsed = hideHeaders ? false : (collapsed[group.status] ?? false);
          return (
            <Box
              key={group.status}
              tagName="section"
              border={groupIndex > 0 ? "top" : undefined}
              borderTone="faint"
              data-status-group={group.status}
            >
              {hideHeaders ? null : (
                <StatusGroupHeader
                  status={group.status}
                  count={group.count}
                  collapsed={isCollapsed}
                  onToggle={() =>
                    setCollapsed((current) => ({
                      ...current,
                      [group.status]: !isCollapsed,
                    }))
                  }
                />
              )}
              {isCollapsed ? null : (
                <Box border={hideHeaders ? undefined : "top"} borderTone="faint">
                  {group.issues.map((issue) => (
                    <IssueListRow
                      key={`${issue.projectId}:${issue.id}`}
                      organizationSlug={organizationSlug}
                      issue={issue}
                      showProject={showProject}
                      detailScope={detailScope}
                      selectionEnabled={selectionEnabled}
                      selected={isIssueSelected?.(issue as T) ?? false}
                      selectionDisabled={selectionDisabled}
                      disableInlineEdits={disableInlineEdits}
                      onSelectionChange={(item, checked) =>
                        onIssueSelectionChange?.(item as T, checked)
                      }
                      onActivate={(item) => onIssueActivate(item as T)}
                      onActivateKeyDown={(event, item) => handleKeyDown(event, item as T)}
                    />
                  ))}
                </Box>
              )}
            </Box>
          );
        })}
        {isFetchingMore
          ? Array.from({ length: 3 }).map((_, index) => <IssueRowSkeleton key={`more-${index}`} />)
          : null}
      </div>

      {hasMore && onLoadMore ? (
        <Row spacing="0" alignX="center">
          <Button
            type="button"
            variant="outline"
            onClick={onLoadMore}
            pending={isFetchingMore}
            pendingLabel={loadingMoreLabel ?? intl.formatMessage(messages.loadingMore)}
            shape="pill"
          >
            {loadMoreLabel ?? intl.formatMessage(messages.loadMore)}
          </Button>
        </Row>
      ) : null}
    </Rows>
  );
}
