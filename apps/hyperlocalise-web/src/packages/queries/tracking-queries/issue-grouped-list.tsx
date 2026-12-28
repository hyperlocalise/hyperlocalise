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
import { ForwardIcon } from "@/components/ui/app-icons";
import { NoValue } from "@/components/ui/no-value";
import { createElement, useState, type ReactNode, type SyntheticEvent } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice, type FailureNoticeState } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import {
  RecordLine,
  RecordLineDetails,
  RecordLineFacts,
  RecordLineTime,
} from "@/components/ui/record-line";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ROW_MENU_OPEN_CLASS_NAME,
  RowMenu,
  RowMenuButton,
  type RowMenuContent,
} from "@/components/ui/row-menu";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { cn } from "@/lib/primitives/cn";
import { RelativeTime } from "@/components/ui/relative-time";
import { SearchMatch } from "@/components/ui/search-match";
import { StringMatchPlace } from "@/packages/strings/describing-strings/match-place";

import { IssuePriorityIcon } from "./issue-priority-icon";
import {
  useIssueRowMenu,
  type IssueMenuEditing,
  type IssueMenuLinkRenderer,
} from "./issue-row-menu";
import { IssueStatusIcon } from "./issue-status-icon";
import { isForAllLanguages, issueStatusLabel } from "./issue-labels";
import { issueLabelMessages } from "./issue-labels.messages";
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
  /** The string it is about. Without a language, it is then about the string in all of them. */
  key?: string | null;
  assignee: string | null;
  assigneeUserId: string | null;
  updatedAt: string;
  priority?: string | null;
  issueType?: string;
  /** What it asks, for a search that found it there. */
  description?: string | null;
  /** Where its string is. */
  sourcePath?: string | null;
  segmentId?: string | null;
  translationKeyId?: string | null;
  projectName?: string;
};

type IssueLinkProps = {
  issue: IssueGroupedListItem;
  className: string;
  /** Keeps a click on the link from opening the row as well. */
  onClick: (event: SyntheticEvent) => void;
  onKeyDown: (event: SyntheticEvent) => void;
  children: ReactNode;
};

/** What the app puts in a row: where its links lead, and the person, who can be changed there. */
export type IssueRowRenderers = {
  renderIssueLink: (link: IssueLinkProps) => ReactNode;
  /** Without it the row doesn't name the project. */
  renderProjectLink?: (link: IssueLinkProps) => ReactNode;
  renderAssignee: (cell: {
    issue: IssueGroupedListItem;
    disabled: boolean;
    /** Shown under the row, because the cell has room for one icon. */
    failure: FailureNoticeState;
  }) => ReactNode;
  /** The pages that the menu of a row opens. */
  renderMenuLink?: IssueMenuLinkRenderer;
};

function IssueRowSkeleton() {
  return (
    <Box display="flex" alignY="center" spacing="1.5u" paddingX="1.5u" paddingY="1u">
      <Skeleton shape="round" size={5} />
      <Skeleton height={4} width={64} maxWidth="1/2" />
      <Skeleton height={4} width={16} align="end" />
      <Skeleton shape="round" size={6} />
      <Skeleton height={4} width={10} />
      {/* Where the "..." button of a row will be. */}
      <Skeleton shape="round" size={6} />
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
  const chevron = collapsed ? ForwardIcon : CaretDownIcon;

  return (
    <button
      type="button"
      className="flex h-8 max-sm:h-11 w-full items-center gap-2 bg-muted-faint px-3 text-start text-xs font-medium text-foreground hover:bg-accent-muted"
      aria-expanded={!collapsed}
      onClick={onToggle}
    >
      {createElement(chevron, { className: "size-3.5 text-muted-foreground" })}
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

function issueRowKey(issue: IssueGroupedListItem) {
  return `${issue.projectId}:${issue.id}`;
}

function IssueListRow({
  issue,
  menu,
  renderIssueLink,
  renderProjectLink,
  renderAssignee,
  onActivate,
  selectionEnabled = false,
  selected = false,
  selectionDisabled = false,
  disableInlineEdits = false,
  isNew = false,
  isStacked = false,
  onSelectionChange,
}: Omit<IssueRowRenderers, "renderMenuLink"> & {
  issue: IssueGroupedListItem;
  menu: RowMenuContent;
  onActivate: (issue: IssueGroupedListItem) => void;
  selectionEnabled?: boolean;
  selected?: boolean;
  selectionDisabled?: boolean;
  disableInlineEdits?: boolean;
  /** Just created: it flashes once. */
  isNew?: boolean;
  isStacked?: boolean;
  onSelectionChange?: (issue: IssueGroupedListItem, checked: boolean, shiftKey: boolean) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const stopPropagation = (event: SyntheticEvent) => {
    event.stopPropagation();
  };

  const assignee = (
    <Box onClick={stopPropagation} onKeyDown={stopPropagation}>
      {renderAssignee({ issue, disabled: disableInlineEdits, failure })}
    </Box>
  );
  // A bigger target for the pointer. The keyboard opens the issue with the link inside.
  const openOnPress = { role: "presentation", onClick: () => onActivate(issue) };

  return (
    <>
      <RowMenu {...menu}>
        <div
          data-list-row={issue.id}
          data-selected={selected || undefined}
          className={cn(
            ROW_MENU_OPEN_CLASS_NAME,
            "flex border-t border-border-faint px-3 text-sm first:border-t-0",
            isStacked
              ? "cursor-pointer flex-col gap-1 py-2"
              : "h-9 items-center gap-2.5 max-sm:h-auto max-sm:items-start max-sm:py-2.5",
            selected ? "bg-primary-muted/40" : "hover:bg-accent-muted",
            isNew && "animate-suggestion-flash motion-reduce:animate-none",
          )}
          {...(isStacked ? openOnPress : {})}
        >
          {isStacked ? (
            <>
              {renderIssueLink({
                issue,
                className: "line-clamp-3 text-foreground hover:underline",
                onClick: stopPropagation,
                onKeyDown: stopPropagation,
                children: <SearchMatch text={issue.title} />,
              })}
              <Box display="flex" alignY="center" spacing="1u" textSize="xsmall" textTone="subtle">
                <IssuePriorityIcon priority={issue.priority} size="sm" className="shrink-0" />
                <Text tagName="span" font="mono" size="inherit" numeric="tabular">
                  <SearchMatch text={issue.identifier} />
                </Text>
                {/* The narrow panel lists one language's queries, so only these need a mark. */}
                {isForAllLanguages(issue) ? (
                  <Text tagName="span" size="inherit" lineClamp={1}>
                    <FormattedMessage {...issueLabelMessages.allLanguages} />
                  </Text>
                ) : null}
                <RelativeTime value={issue.updatedAt} format="compact" />
                <Box pushToEnd>{assignee}</Box>
                {/* A click beside the button opens the query, one on it must not. */}
                <Box onClick={stopPropagation} onKeyDown={stopPropagation}>
                  <RowMenuButton />
                </Box>
              </Box>
            </>
          ) : (
            <>
              {selectionEnabled ? (
                <Checkbox
                  checked={selected}
                  disabled={selectionDisabled}
                  aria-label={intl.formatMessage(messages.rowSelectAria, { title: issue.title })}
                  onCheckedChange={(checked, { shiftKey }) =>
                    onSelectionChange?.(issue, checked === true, shiftKey)
                  }
                  onClick={stopPropagation}
                />
              ) : null}
              <RecordLine {...openOnPress}>
                <IssuePriorityIcon
                  priority={issue.priority}
                  size="sm"
                  className="shrink-0 max-sm:mt-0.5"
                />
                <Box minWidth="0" flexSize="grow" overflow="hidden">
                  <Row spacing="1u" alignY="center" collapseBelow="small">
                    <Box minWidth="0">
                      {renderIssueLink({
                        issue,
                        className:
                          "text-foreground hover:underline max-sm:line-clamp-2 max-sm:font-medium sm:block sm:truncate",
                        onClick: stopPropagation,
                        onKeyDown: stopPropagation,
                        children: (
                          <>
                            <Box tagName="span" paddingEnd="1u" hideBelow="small">
                              <Text
                                tagName="span"
                                font="mono"
                                size="xsmall"
                                numeric="tabular"
                                tone="subtle"
                              >
                                <SearchMatch text={issue.identifier} />
                              </Text>
                            </Box>
                            <SearchMatch text={issue.title} />
                          </>
                        ),
                      })}
                    </Box>
                    <StringMatchPlace
                      shown={[issue.identifier, issue.title, issue.projectName ?? ""]}
                      hidden={{
                        description: issue.description ?? undefined,
                        path: issue.sourcePath ?? undefined,
                      }}
                    />
                  </Row>
                </Box>
                <RecordLineDetails>
                  <RecordLineFacts>
                    <Box hideAbove="small">
                      <Text
                        tagName="span"
                        font="mono"
                        size="xsmall"
                        numeric="tabular"
                        tone="subtle"
                      >
                        <SearchMatch text={issue.identifier} />
                      </Text>
                    </Box>
                    {issue.targetLocale ? (
                      <Box hideAbove="small">
                        <Language locale={issue.targetLocale} show="code" />
                      </Box>
                    ) : isForAllLanguages(issue) ? (
                      <Box hideAbove="small">
                        <FormattedMessage {...issueLabelMessages.allLanguages} />
                      </Box>
                    ) : null}
                    {issue.projectName
                      ? renderProjectLink?.({
                          issue,
                          className:
                            "min-w-0 truncate text-muted-foreground hover:text-foreground hover:underline sm:hidden md:inline md:max-w-[7rem]",
                          onClick: stopPropagation,
                          onKeyDown: stopPropagation,
                          children: <SearchMatch text={issue.projectName} />,
                        })
                      : null}
                  </RecordLineFacts>
                  <span className="hidden w-24 shrink-0 truncate sm:inline">
                    {issue.targetLocale ? (
                      <Language locale={issue.targetLocale} show="code" />
                    ) : isForAllLanguages(issue) ? (
                      <FormattedMessage {...issueLabelMessages.allLanguages} />
                    ) : (
                      <NoValue />
                    )}
                  </span>
                  {assignee}
                  <RecordLineTime>
                    <RelativeTime value={issue.updatedAt} format="compact" />
                  </RecordLineTime>
                </RecordLineDetails>
              </RecordLine>
              <RowMenuButton />
            </>
          )}
        </div>
      </RowMenu>
      {failure.notice ? (
        <Box paddingX="1.5u" paddingBottom="1u">
          {failure.notice}
        </Box>
      ) : null}
    </>
  );
}

/** Queries by status, each group with its count. A group folds, and loads more on demand. */
export function IssueGroupedList<T extends IssueGroupedListItem>({
  issues,
  summary,
  activeStatus,
  renderIssueLink,
  renderProjectLink,
  renderAssignee,
  renderMenuLink,
  editing,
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
  layout = "row",
  selectionEnabled = false,
  isIssueSelected,
  selectionDisabled = false,
  disableInlineEdits = false,
  onIssueSelectionChange,
  newIssueId,
}: IssueRowRenderers & {
  /** What the menu of a query can change. */
  editing?: (issue: IssueGroupedListItem) => IssueMenuEditing | null;
  issues: T[];
  summary?: IssueListSummaryCounts;
  activeStatus?: string;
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
  /** `stacked` gives the whole title its own lines, for a narrow panel. It has no checkboxes. */
  layout?: "row" | "stacked";
  selectionEnabled?: boolean;
  isIssueSelected?: (issue: T) => boolean;
  selectionDisabled?: boolean;
  disableInlineEdits?: boolean;
  onIssueSelectionChange?: (issue: T, checked: boolean) => void;
  /** The query just created here, which flashes once. */
  newIssueId?: string | null;
}) {
  const intl = useIntl();
  const menuOf = useIssueRowMenu({ renderMenuLink, editing });
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const groups = groupIssuesByStatus(issues, { activeStatus, hasMore, summary });
  // Only a single-status filter hides headers. Do not use groups.length —
  // pagination may have loaded only one status so far while summary spans more.
  const hideHeaders = Boolean(activeStatus);
  const shownIssues = groups.flatMap((group) =>
    !hideHeaders && collapsed[group.status] ? [] : group.issues,
  ) as T[];
  const select = useRangeSelection({
    ids: shownIssues.map(issueRowKey),
    selectedCount: isIssueSelected ? issues.filter(isIssueSelected).length : 0,
    onSelect: (keys, checked) => {
      const inRange = new Set(keys);
      for (const issue of shownIssues) {
        if (inRange.has(issueRowKey(issue))) onIssueSelectionChange?.(issue, checked);
      }
    },
  });

  if (isLoading) {
    return (
      <div
        role="status"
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
                      key={issueRowKey(issue)}
                      issue={issue}
                      menu={menuOf(issue)}
                      renderIssueLink={renderIssueLink}
                      renderProjectLink={renderProjectLink}
                      renderAssignee={renderAssignee}
                      selectionEnabled={selectionEnabled}
                      selected={isIssueSelected?.(issue as T) ?? false}
                      selectionDisabled={selectionDisabled}
                      disableInlineEdits={disableInlineEdits}
                      isNew={issue.id === newIssueId}
                      isStacked={layout === "stacked"}
                      onSelectionChange={(item, checked, shiftKey) =>
                        select(issueRowKey(item), checked, shiftKey)
                      }
                      onActivate={(item) => onIssueActivate(item as T)}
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
