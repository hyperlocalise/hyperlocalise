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
import { ChatCircleIcon, ChecksIcon, FunnelSimpleIcon } from "@phosphor-icons/react";
import { Badge } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/icon-tile";
import { createElement, memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import Link from "next/link";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { inboxBellMessages } from "@/components/app-shell/inbox-bell/inbox-bell.messages";
import { formatNewDueDate, formatUrgent } from "@/components/app-shell/inbox-bell/inbox-update-row";
import { isDueType, isStringComment } from "@/components/app-shell/inbox-bell/inbox-updates";
import {
  InboxViewSwitch,
  type InboxView,
} from "@/components/app-shell/inbox-bell/inbox-view-switch";
import { UnreadDot } from "@/components/app-shell/inbox-bell/unread-dot";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Text, TypographyMuted, TypographySmall } from "@/components/ui/typography";
import { stripMarkdown } from "@/lib/markdown/strip-markdown";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";
import { RelativeTime } from "@/components/ui/relative-time";

import {
  getConversationListItemVisual,
  getNotificationListItemVisual,
  INBOX_BADGE_INTENTS,
  INBOX_ICON_TILE_TONES,
  INBOX_TONE_CLASS_NAMES,
  type InboxTone,
  type InboxListItemVisual,
} from "./inbox-list-item-visuals";
import {
  groupInboxIndexItems,
  notificationAsOfNow,
  rowNotifications,
  sectionInboxRows,
  stripTitleLocaleSuffix,
  type InboxListRow,
  type InboxListSection,
  type InboxListSectionId,
} from "./inbox-list-grouping";
import { getInboxJobDue } from "./inbox-job-due";
import { InboxLocaleChip } from "./inbox-locale-chip";
import {
  DEFAULT_INBOX_LIST_FILTERS,
  filterInboxIndexItems,
  INBOX_CONVERSATION_TYPE_FILTERS,
  INBOX_NOTIFICATION_TYPE_FILTERS,
  INBOX_PRIORITY_FILTERS,
  INBOX_READ_FILTERS,
  isInboxListFiltersActive,
  type InboxIndexItem,
  type InboxListFilters,
  type InboxPriorityFilter,
  type InboxTypeFilter,
} from "./inbox-list-filters";
import { inboxListMessages } from "./inbox-list.messages";
import type { InboxIssueNotification } from "./inbox-notifications-api";
import { approvalSummary } from "./inbox-approval-panel";
import { glossaryProposalSummary } from "./glossary-proposal-notification";
import { inboxNotificationsMessages } from "./inbox-notifications.messages";
import {
  getConversationParticipantAvatar,
  getSourceLabel,
  type Conversation,
  type InboxCurrentUser,
} from "./inbox-types";

export type { InboxIndexItem };

export type InboxListItemSelection =
  | { kind: "conversation"; id: string }
  | { kind: "notification"; id: string };

export type InboxItemHref = (item: InboxListItemSelection) => string;

export type InboxSelection =
  | { kind: "conversation"; id: string }
  | { kind: "notification"; id: string }
  | { kind: "new" }
  | null;

export function resolveInboxSelection(input: {
  composeNew: boolean;
  urlConversationId?: string;
  urlNotificationId?: string;
  firstConversationId?: string;
  firstNotificationId?: string;
}): InboxSelection {
  if (input.composeNew) {
    return { kind: "new" };
  }
  if (input.urlNotificationId) {
    return { kind: "notification", id: input.urlNotificationId };
  }
  if (input.urlConversationId) {
    return { kind: "conversation", id: input.urlConversationId };
  }
  if (input.firstConversationId) {
    return { kind: "conversation", id: input.firstConversationId };
  }
  if (input.firstNotificationId) {
    return { kind: "notification", id: input.firstNotificationId };
  }
  return null;
}

export function inboxSelectionsEqual(left: InboxSelection, right: InboxSelection): boolean {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }
  if (left.kind === "new" && right.kind === "new") {
    return true;
  }
  if (left.kind === "conversation" && right.kind === "conversation") {
    return left.id === right.id;
  }
  if (left.kind === "notification" && right.kind === "notification") {
    return left.id === right.id;
  }
  return false;
}

/** Plain-text secondary line for notification rows (strips mention markdown etc.). */
export function notificationSecondaryText(excerpt: string | undefined, fallback: string): string {
  const source = excerpt?.trim() || fallback;
  return stripMarkdown(source) || source;
}

/** Conversations and notifications, newest first. An approval request is both, and is listed once. */
export function buildInboxIndexItems(
  conversations: Conversation[],
  notifications: InboxIssueNotification[],
): InboxIndexItem[] {
  const notified = new Set(notifications.map(({ payload }) => payload.interactionId));
  const items: InboxIndexItem[] = [
    ...conversations
      .filter(({ id }) => !notified.has(id))
      .map((conversation) => ({
        kind: "conversation" as const,
        conversation,
        sortAt: conversation.lastMessageAt || conversation.createdAt,
      })),
    ...notifications.map((notification) => ({
      kind: "notification" as const,
      notification,
      sortAt: notification.createdAt,
    })),
  ];

  return items.toSorted((left, right) => {
    const byTime = right.sortAt.localeCompare(left.sortAt);
    if (byTime !== 0) {
      return byTime;
    }
    const leftId = left.kind === "conversation" ? left.conversation.id : left.notification.id;
    const rightId = right.kind === "conversation" ? right.conversation.id : right.notification.id;
    return rightId.localeCompare(leftId);
  });
}

const readFilterMessage = {
  all: inboxListMessages.filterReadAll,
  unread: inboxListMessages.filterReadUnread,
  read: inboxListMessages.filterReadRead,
} as const;

function inboxTypeFilterLabel(type: InboxTypeFilter, intl: IntlShape): string {
  switch (type) {
    case "all":
      return intl.formatMessage(inboxListMessages.filterTypeAll);
    case "conversations":
      return intl.formatMessage(inboxListMessages.filterTypeConversations);
    case "notifications":
      return intl.formatMessage(inboxListMessages.filterTypeNotifications);
    case "chat_ui":
    case "email_agent":
    case "github_agent":
    case "slack_agent":
    case "web_chat":
      return getSourceLabel(type, intl);
    case "mentions":
      return intl.formatMessage(inboxListMessages.filterTypeMentions);
    case "tasks":
      return intl.formatMessage(inboxListMessages.filterTypeTasks);
    case "queries":
      return intl.formatMessage(inboxListMessages.filterTypeQueries);
    case "qa":
      return intl.formatMessage(inboxListMessages.filterTypeQa);
    case "glossary":
      return intl.formatMessage(inboxListMessages.filterTypeGlossary);
    case "approvals":
      return intl.formatMessage(inboxListMessages.filterTypeApprovals);
    case "automations":
      return intl.formatMessage(inboxListMessages.filterTypeAutomations);
    default:
      return assertNever(type);
  }
}

function inboxPriorityFilterLabel(priority: InboxPriorityFilter, intl: IntlShape): string {
  switch (priority) {
    case "all":
      return intl.formatMessage(inboxListMessages.filterPriorityAll);
    case "P0":
      return intl.formatMessage(inboxListMessages.filterPriorityP0);
    case "P1":
      return intl.formatMessage(inboxListMessages.filterPriorityP1);
    case "P2":
      return intl.formatMessage(inboxListMessages.filterPriorityP2);
    case "none":
      return intl.formatMessage(inboxListMessages.filterPriorityNone);
    default:
      return assertNever(priority);
  }
}

function InboxListFiltersToolbar({
  filters,
  viewSwitch,
  onFiltersChange,
  onMarkAllRead,
}: {
  filters: InboxListFilters;
  viewSwitch: ReactNode;
  onFiltersChange: (filters: InboxListFilters) => void;
  onMarkAllRead?: () => void;
}) {
  const intl = useIntl();
  const priorityActive = filters.priority !== "all";
  const typeActive = filters.type !== "all";

  return (
    <Box
      display="flex"
      flexSize="fixed"
      flexDirection="column"
      spacing="1u"
      border="bottom"
      padding="1u"
    >
      <Box display="flex" alignX="spaceBetween" alignY="center" spacing="1u">
        {viewSwitch}
        {onMarkAllRead ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={intl.formatMessage(inboxNotificationsMessages.markAllRead)}
                  onClick={onMarkAllRead}
                >
                  <ChecksIcon />
                </Button>
              }
            />
            <TooltipContent>
              <FormattedMessage {...inboxNotificationsMessages.markAllRead} />
            </TooltipContent>
          </Tooltip>
        ) : null}
      </Box>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Row
          role="group"
          aria-label={intl.formatMessage(inboxListMessages.filterReadAria)}
          spacing="0.25u"
          alignY="center"
          width="auto"
          minWidth="0"
        >
          {INBOX_READ_FILTERS.map((read) => {
            const isActive = filters.read === read;
            return (
              <Button
                key={read}
                type="button"
                variant="ghost"
                size="xs"
                aria-pressed={isActive}
                className={cn(isActive && "bg-muted text-foreground")}
                onClick={() => onFiltersChange({ ...filters, read })}
              >
                <FormattedMessage {...readFilterMessage[read]} />
              </Button>
            );
          })}
        </Row>
        <Row
          spacing="0.5u"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
          minWidth="0"
        >
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className={cn("gap-1 font-normal", typeActive && "border-success-border")}
                  aria-label={`${intl.formatMessage(inboxListMessages.filterTypeAria)}: ${inboxTypeFilterLabel(filters.type, intl)}`}
                />
              }
            >
              <FunnelSimpleIcon className="size-3" />
              <Text tagName="span" maxWidth="6rem" lineClamp={1} size="inherit">
                {inboxTypeFilterLabel(filters.type, intl)}
              </Text>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" width="xs">
              <DropdownMenuRadioGroup
                value={filters.type}
                onValueChange={(value) =>
                  onFiltersChange({ ...filters, type: value as InboxTypeFilter })
                }
              >
                <DropdownMenuRadioItem value="all">
                  <FormattedMessage {...inboxListMessages.filterTypeAll} />
                </DropdownMenuRadioItem>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <FormattedMessage {...inboxListMessages.filterTypeGroupConversations} />
                  </DropdownMenuLabel>
                  {INBOX_CONVERSATION_TYPE_FILTERS.map((type) => (
                    <DropdownMenuRadioItem key={type} value={type}>
                      {inboxTypeFilterLabel(type, intl)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <FormattedMessage {...inboxListMessages.filterTypeGroupNotifications} />
                  </DropdownMenuLabel>
                  {INBOX_NOTIFICATION_TYPE_FILTERS.map((type) => (
                    <DropdownMenuRadioItem key={type} value={type}>
                      {inboxTypeFilterLabel(type, intl)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className={cn("gap-1 font-normal", priorityActive && "border-success-border")}
                  aria-label={`${intl.formatMessage(inboxListMessages.filterPriorityAria)}: ${inboxPriorityFilterLabel(filters.priority, intl)}`}
                />
              }
            >
              <Text tagName="span" maxWidth="5rem" lineClamp={1} size="inherit">
                {inboxPriorityFilterLabel(filters.priority, intl)}
              </Text>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" width="2xs">
              <DropdownMenuRadioGroup
                value={filters.priority}
                onValueChange={(value) =>
                  onFiltersChange({ ...filters, priority: value as InboxPriorityFilter })
                }
              >
                {INBOX_PRIORITY_FILTERS.map((priority) => (
                  <DropdownMenuRadioItem key={priority} value={priority}>
                    {inboxPriorityFilterLabel(priority, intl)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </Row>
      </Row>
    </Box>
  );
}

export function notificationPreviewText(
  notification: InboxIssueNotification,
  actorName: string,
  intl: IntlShape,
): string {
  switch (notification.type) {
    case "qa_errors_increased":
      return intl.formatMessage(inboxNotificationsMessages.qaErrorsIncreased, {
        count: notification.payload.errorsChange ?? 0,
      });
    case "qa_scan_failed":
      return intl.formatMessage(inboxNotificationsMessages.qaScanFailed);
    case "job_assigned":
      return notification.actor
        ? intl.formatMessage(inboxNotificationsMessages.jobAssigned, { actor: actorName })
        : intl.formatMessage(inboxNotificationsMessages.jobAssignedNoActor);
    case "job_ready_for_review":
      return intl.formatMessage(inboxNotificationsMessages.jobReadyForReview);
    case "job_opened":
      return intl.formatMessage(inboxNotificationsMessages.jobOpened);
    case "job_available":
      return intl.formatMessage(inboxNotificationsMessages.jobAvailable);
    case "job_unclaimed":
      return intl.formatMessage(inboxNotificationsMessages.jobUnclaimed);
    case "job_declined":
      return notification.payload.declineReason
        ? intl.formatMessage(inboxNotificationsMessages.jobDeclinedWithReason, {
            actor: actorName,
            reason: notification.payload.declineReason,
          })
        : intl.formatMessage(inboxNotificationsMessages.jobDeclined, { actor: actorName });
    case "job_completed":
      return intl.formatMessage(inboxNotificationsMessages.jobCompleted);
    case "job_cancelled":
      return intl.formatMessage(inboxNotificationsMessages.jobCancelled);
    case "job_failed":
      return intl.formatMessage(inboxNotificationsMessages.jobFailed);
    case "job_marked_urgent":
      return formatUrgent(notification.payload, intl);
    case "job_due_soon":
    case "job_overdue":
    case "job_due_changed":
    case "job_late":
      if (!notification.payload.dueAt) {
        return intl.formatMessage(inboxBellMessages.dueRemoved);
      }
      if (notification.type === "job_due_changed") {
        return formatNewDueDate(
          notification.payload.dueAt,
          notification.payload.previousDueAt,
          intl,
        );
      }
      return intl.formatMessage(
        notification.type === "job_due_soon"
          ? inboxNotificationsMessages.jobDueSoon
          : notification.type === "job_late"
            ? inboxNotificationsMessages.jobLate
            : inboxNotificationsMessages.jobOverdue,
        {
          actor: actorName,
          dueAt: intl.formatDate(notification.payload.dueAt, {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          }),
        },
      );
    case "sent_back":
      return notificationSecondaryText(
        notification.payload.commentExcerpt,
        intl.formatMessage(inboxNotificationsMessages.stringSentBack, {
          actor: actorName,
          key: notification.payload.issueTitle,
        }),
      );
    case "source_changed":
      return intl.formatMessage(inboxBellMessages.sourceChanged, {
        count: notification.payload.stringCount ?? 1,
      });
    case "query_answered":
      return notificationSecondaryText(
        notification.payload.commentExcerpt,
        intl.formatMessage(inboxNotificationsMessages.queryAnswered, { actor: actorName }),
      );
    case "glossary_proposal_approved":
    case "glossary_proposal_rejected":
      return glossaryProposalSummary(notification, intl);
    case "approval_requested":
    case "approval_due_soon":
      return approvalSummary(notification, intl);
    case "glossary_proposals_waiting":
      return intl.formatMessage(inboxBellMessages.termsWaiting, {
        count: notification.payload.proposalCount ?? 1,
      });
    case "run_failed":
      return intl.formatMessage(inboxBellMessages.runFailed);
    default:
      if (isStringComment(notification)) {
        return notificationSecondaryText(
          notification.payload.commentExcerpt,
          intl.formatMessage(
            notification.type === "mentioned"
              ? inboxNotificationsMessages.stringMentioned
              : inboxNotificationsMessages.stringComment,
            { actor: actorName, key: notification.payload.issueTitle },
          ),
        );
      }
      return notificationSecondaryText(
        notification.payload.commentExcerpt,
        intl.formatMessage(issueNotificationPreviewMessage(notification.type), {
          actor: actorName,
          issueTitle: notification.payload.issueTitle,
        }),
      );
  }
}

function issueNotificationPreviewMessage(type: InboxIssueNotification["type"]): MessageDescriptor {
  switch (type) {
    case "assigned":
      return inboxNotificationsMessages.assigned;
    case "mentioned":
      return inboxNotificationsMessages.mentioned;
    case "comment":
      return inboxNotificationsMessages.comment;
    case "status_changed":
      return inboxNotificationsMessages.statusChanged;
    case "assignee_changed":
      return inboxNotificationsMessages.assigneeChanged;
    case "source_mistake_raised":
      return inboxNotificationsMessages.sourceMistakeRaised;
    default:
      return inboxNotificationsMessages.comment;
  }
}

export const InboxList = memo(function InboxList({
  conversations,
  currentUser,
  filters: filtersProp,
  hasMoreNotifications,
  isError,
  isLoading,
  isLoadingMoreNotifications,
  notifications,
  onFiltersChange,
  onLoadMoreNotifications,
  onMarkAllRead,
  onMarkRead,
  onSelectItem,
  itemHref,
  selection,
  unreadNotificationCount,
}: {
  conversations: Conversation[];
  currentUser: InboxCurrentUser;
  filters?: InboxListFilters;
  hasMoreNotifications: boolean;
  isError: boolean;
  isLoading: boolean;
  isLoadingMoreNotifications: boolean;
  notifications: InboxIssueNotification[];
  onFiltersChange?: (filters: InboxListFilters) => void;
  onLoadMoreNotifications: () => void;
  onMarkAllRead?: () => void;
  onMarkRead?: (notificationIds: string[]) => void;
  onSelectItem: (selection: InboxListItemSelection) => void;
  itemHref?: InboxItemHref;
  selection: InboxSelection;
  unreadNotificationCount: number;
}) {
  const intl = useIntl();
  const [uncontrolledFilters, setUncontrolledFilters] = useState<InboxListFilters>(
    DEFAULT_INBOX_LIST_FILTERS,
  );
  const filters = filtersProp ?? uncontrolledFilters;
  const setFilters = onFiltersChange ?? setUncontrolledFilters;
  const allItems = useMemo(
    () => buildInboxIndexItems(conversations, notifications),
    [conversations, notifications],
  );
  const items = useMemo(() => filterInboxIndexItems(allItems, filters), [allItems, filters]);
  const timeZone = displayTimeZone(intl);
  const { needsYou, sections, view, showView } = useInboxViews({ items, selection, timeZone });
  useInboxListKeyboardNavigation({ sections, selection, showView });
  const filtersActive = isInboxListFiltersActive(filters);
  const isComposingNew = selection?.kind === "new";
  const showMarkAllRead = unreadNotificationCount > 0 && onMarkAllRead;
  const isFilteredEmpty = !isLoading && !isError && allItems.length > 0 && items.length === 0;
  const canLoadMoreFilteredPage = isFilteredEmpty && hasMoreNotifications;
  const autoLoadPageKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!canLoadMoreFilteredPage || isLoadingMoreNotifications) {
      return;
    }
    const pageKey = `${filters.priority}:${filters.read}:${filters.type}:${notifications.length}`;
    if (autoLoadPageKeyRef.current === pageKey) {
      return;
    }
    autoLoadPageKeyRef.current = pageKey;
    onLoadMoreNotifications();
  }, [
    canLoadMoreFilteredPage,
    filters.read,
    filters.priority,
    filters.type,
    isLoadingMoreNotifications,
    notifications.length,
    onLoadMoreNotifications,
  ]);

  return (
    <section className="flex max-h-[40svh] min-h-0 shrink-0 flex-col overflow-hidden border-border lg:h-full lg:max-h-none lg:shrink lg:border-e">
      <InboxListFiltersToolbar
        filters={filters}
        onFiltersChange={setFilters}
        onMarkAllRead={showMarkAllRead ? onMarkAllRead : undefined}
        viewSwitch={
          <InboxViewSwitch
            view={view}
            needsYouCount={needsYou.count}
            otherUnread={needsYou.otherUnread}
            shortcutKeys={VIEW_SHORTCUTS}
            onViewChange={showView}
          />
        }
      />
      <ScrollArea height="fill">
        <Box padding="1u">
          {isLoading ? (
            <ConversationListSkeleton />
          ) : isError ? (
            <Box paddingX="1.5u" paddingY="2u">
              <TypographyMuted>
                <FormattedMessage {...inboxNotificationsMessages.loadError} />
              </TypographyMuted>
            </Box>
          ) : items.length === 0 && !isComposingNew ? (
            <Box
              display="flex"
              flexDirection="column"
              alignY="start"
              spacing="1u"
              paddingX="1.5u"
              paddingY="2u"
            >
              <TypographyMuted>
                <FormattedMessage
                  {...(filtersActive && isFilteredEmpty
                    ? hasMoreNotifications
                      ? inboxListMessages.filterEmptyHasMore
                      : inboxListMessages.filterEmpty
                    : inboxNotificationsMessages.empty)}
                />
              </TypographyMuted>
              {filtersActive && isFilteredEmpty ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setFilters(DEFAULT_INBOX_LIST_FILTERS)}
                >
                  <FormattedMessage {...inboxListMessages.clearFilters} />
                </Button>
              ) : null}
              {hasMoreNotifications ? (
                <InboxLoadMoreNotifications
                  disabled={isLoadingMoreNotifications}
                  onLoadMore={onLoadMoreNotifications}
                />
              ) : null}
            </Box>
          ) : (
            <Rows spacing="0.5u">
              {isComposingNew ? <NewRequestListItem /> : null}
              {sections.length === 0 ? (
                <Box paddingX="1.5u" paddingY="2u">
                  <TypographyMuted>
                    <FormattedMessage
                      {...(view === "needsYou"
                        ? inboxBellMessages.nothingNeedsYou
                        : inboxBellMessages.nothingOther)}
                    />
                  </TypographyMuted>
                </Box>
              ) : null}
              {sections.map((section) => (
                <Rows
                  key={section.id}
                  role="group"
                  {...(section.id === "needsYou"
                    ? { "aria-label": intl.formatMessage(inboxBellMessages.needsYou) }
                    : { "aria-labelledby": `inbox-section-${section.id}` })}
                  spacing="0.25u"
                >
                  {/* The pill above names this one. */}
                  {section.id === "needsYou" ? null : (
                    <InboxListSectionHeading id={section.id} count={section.rows.length} />
                  )}
                  {section.rows.map((row) =>
                    row.kind === "conversation" ? (
                      <ConversationListItem
                        key={`conversation:${row.conversation.id}`}
                        conversation={row.conversation}
                        currentUser={currentUser}
                        isSelected={
                          selection?.kind === "conversation" && selection.id === row.conversation.id
                        }
                        href={itemHref?.({ kind: "conversation", id: row.conversation.id })}
                        onSelect={(id) => onSelectItem({ kind: "conversation", id })}
                      />
                    ) : (
                      <NotificationListItem
                        key={`notification:${row.notification.id}`}
                        row={row}
                        isSelected={
                          selection?.kind === "notification" &&
                          (selection.id === row.notification.id ||
                            row.earlier.some((earlier) => earlier.id === selection.id))
                        }
                        href={itemHref?.({ kind: "notification", id: row.notification.id })}
                        onMarkRead={onMarkRead}
                        onSelect={(id) => onSelectItem({ kind: "notification", id })}
                      />
                    ),
                  )}
                </Rows>
              ))}
              {hasMoreNotifications ? (
                <InboxLoadMoreNotifications
                  disabled={isLoadingMoreNotifications}
                  onLoadMore={onLoadMoreNotifications}
                />
              ) : null}
            </Rows>
          )}
        </Box>
      </ScrollArea>
    </section>
  );
});

const VIEW_SHORTCUTS: Record<InboxView, string> = { needsYou: "1", other: "2" };

/**
 * The two views of the list: what waits for the reader, and the rest by day. The open row's view
 * shows until a pill is pressed, and again once another row opens, such as from the bell.
 */
function useInboxViews({
  items,
  selection,
  timeZone,
}: {
  items: InboxIndexItem[];
  selection: InboxSelection;
  timeZone: string;
}) {
  const openId = selection && selection.kind !== "new" ? selection.id : null;
  const all = useMemo(() => {
    const rows = groupInboxIndexItems(items);
    const openRow = rows.find((row) => rowContainsSelection(row, selection));
    // Opening a mention marks it read. It keeps its place until another row opens.
    const justRead = new Set(openRow ? rowNotifications(openRow).map(({ id }) => id) : []);
    return sectionInboxRows(rows, timeZone, { justRead });
  }, [items, selection, timeZone]);

  const [chosen, setChosen] = useState<{ view: InboxView; openId: string | null } | null>(null);
  const waiting = all.filter(({ id }) => id === "needsYou");
  const rest = all.filter(({ id }) => id !== "needsYou");
  const holdsOpenRow = (sections: InboxListSection[]) =>
    sections.some(({ rows }) => rows.some((row) => rowContainsSelection(row, selection)));
  const followed: InboxView =
    waiting.length > 0 && selection?.kind !== "new" && !holdsOpenRow(rest) ? "needsYou" : "other";
  const view = chosen && chosen.openId === openId ? chosen.view : followed;

  return {
    view,
    sections: view === "needsYou" ? waiting : rest,
    needsYou: {
      count: waiting[0]?.rows.length ?? 0,
      otherUnread: rest.some(({ rows }) =>
        rows.some((row) => row.kind === "notification" && row.isUnread),
      ),
    },
    showView: (next: InboxView) => setChosen({ view: next, openId }),
  };
}

const sectionHeadingMessage: Record<Exclude<InboxListSectionId, "needsYou">, MessageDescriptor> = {
  today: inboxListMessages.sectionToday,
  yesterday: inboxListMessages.sectionYesterday,
  earlier: inboxListMessages.sectionEarlier,
};

function InboxListSectionHeading({
  id,
  count,
}: {
  id: Exclude<InboxListSectionId, "needsYou">;
  count: number;
}) {
  return (
    <div
      id={`inbox-section-${id}`}
      className="flex items-center justify-between px-2 pt-3 pb-1 text-xs text-muted-foreground first:pt-1"
    >
      <Text tagName="span" weight="medium" size="inherit">
        <FormattedMessage {...sectionHeadingMessage[id]} />
      </Text>
      <Text tagName="span" numeric="tabular" size="inherit">
        {count}
      </Text>
    </div>
  );
}

export function rowSelection(row: InboxListRow): InboxListItemSelection {
  return row.kind === "conversation"
    ? { kind: "conversation", id: row.conversation.id }
    : { kind: "notification", id: row.notification.id };
}

function rowContainsSelection(row: InboxListRow, selection: InboxSelection): boolean {
  if (!selection || selection.kind === "new") {
    return false;
  }
  if (row.kind === "conversation") {
    return selection.kind === "conversation" && selection.id === row.conversation.id;
  }
  return (
    selection.kind === "notification" &&
    (selection.id === row.notification.id ||
      row.earlier.some((earlier) => earlier.id === selection.id))
  );
}

/**
 * j / k (or Alt with the down / up arrows) move to the next or previous row of the view. The row is
 * clicked, so it navigates and selects exactly as a pointer click does. 1 and 2 switch the view.
 */
function useInboxListKeyboardNavigation({
  sections,
  selection,
  showView,
}: {
  sections: { rows: InboxListRow[] }[];
  selection: InboxSelection;
  showView: (view: InboxView) => void;
}) {
  const intl = useIntl();
  function move(step: 1 | -1) {
    const rows = sections.flatMap((section) => section.rows);
    if (rows.length === 0) {
      return;
    }
    const current = rows.findIndex((row) => rowContainsSelection(row, selection));
    const nextIndex = current === -1 ? 0 : Math.min(rows.length - 1, Math.max(0, current + step));
    if (nextIndex === current) {
      return;
    }
    const next = rowSelection(rows[nextIndex]!);
    const element = document.querySelector<HTMLElement>(
      `[data-inbox-row="${next.kind}:${next.id}"]`,
    );
    if (!element) {
      return;
    }
    element.click();
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "nearest" });
  }
  useShortcutGroup({
    id: "page",
    label: intl.formatMessage(shortcutsMessages.thisPage),
    priority: SHORTCUT_PRIORITY.page,
    shortcuts: [
      {
        id: "inbox-next",
        label: intl.formatMessage(inboxListMessages.nextRow),
        keys: "j alt+arrowdown",
        allowInInput: false,
        repeat: true,
        run: () => move(1),
      },
      {
        id: "inbox-previous",
        label: intl.formatMessage(inboxListMessages.previousRow),
        keys: "k alt+arrowup",
        allowInInput: false,
        repeat: true,
        run: () => move(-1),
      },
      {
        id: "inbox-needs-you",
        label: intl.formatMessage(inboxListMessages.showNeedsYou),
        keys: VIEW_SHORTCUTS.needsYou,
        allowInInput: false,
        run: () => showView("needsYou"),
      },
      {
        id: "inbox-other",
        label: intl.formatMessage(inboxListMessages.showOther),
        keys: VIEW_SHORTCUTS.other,
        allowInInput: false,
        run: () => showView("other"),
      },
    ],
  });
}

function InboxLoadMoreNotifications({
  disabled,
  onLoadMore,
}: {
  disabled: boolean;
  onLoadMore: () => void;
}) {
  return (
    <Box width="full" paddingX="1u" paddingY="0.5u">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        width="full"
        disabled={disabled}
        onClick={onLoadMore}
      >
        <FormattedMessage {...inboxNotificationsMessages.loadMore} />
      </Button>
    </Box>
  );
}

function listItemClassName(isSelected: boolean, isUnread = false) {
  return cn(
    "relative grid w-full grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-md px-2 py-2.5 text-start transition-colors",
    isSelected
      ? "bg-accent text-foreground"
      : "text-foreground hover:bg-accent-muted hover:text-foreground",
    // A bar on the leading edge marks unread rows; the filled background is kept for the selected row.
    isUnread &&
      "before:absolute before:inset-y-2 before:start-0 before:w-0.5 before:rounded-full before:bg-primary-solid",
  );
}

/** A tinted circle with the type icon, for notifications no person caused (deadlines, QA, automations). */
function InboxListItemToneAvatar({ visual }: { visual: InboxListItemVisual }) {
  return (
    <IconTile tone={INBOX_ICON_TILE_TONES[visual.tone]} shape="circle" label={visual.typeIconLabel}>
      {createElement(visual.typeIcon, { size: 16, weight: "bold", className: "shrink-0" })}
    </IconTile>
  );
}

function InboxListItemAvatar({
  visual,
  children,
}: {
  visual: InboxListItemVisual;
  children: ReactNode;
}) {
  return (
    <Box position="relative" flexSize="fixed">
      <Avatar>{children}</Avatar>
      <span
        role="img"
        className={cn(
          "absolute -end-0.5 -bottom-0.5 z-10 flex size-[18px] items-center justify-center rounded-full ring-2 ring-background",
          visual.tone === "neutral"
            ? "bg-card shadow-resting"
            : INBOX_TONE_CLASS_NAMES[visual.tone].tile,
        )}
        aria-label={visual.typeIconLabel}
      >
        {createElement(visual.typeIcon, {
          size: 11,
          weight: "bold",
          className: cn("shrink-0", visual.tone === "neutral" && visual.badgeClassName),
        })}
      </span>
    </Box>
  );
}

function InboxListItemContent({
  title,
  subtitle,
  chips,
  footer,
  timestamp,
  titleWeight = "regular",
  showMeta = true,
  isUnread = false,
  hasDot = false,
}: {
  title: ReactNode;
  subtitle: ReactNode;
  /** Small pills shown before the subtitle, such as the task's languages. */
  chips?: ReactNode;
  footer?: ReactNode;
  timestamp: ReactNode;
  titleWeight?: "regular" | "bold";
  showMeta?: boolean;
  isUnread?: boolean;
  hasDot?: boolean;
}) {
  const intl = useIntl();
  return (
    <Box minWidth="0">
      <Row spacing="1u" alignX="spaceBetween" alignY="start">
        <TypographySmall lineClamp={1} weight={titleWeight === "bold" ? "bold" : undefined}>
          {title}
        </TypographySmall>
        {showMeta && timestamp ? (
          <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
            {timestamp}
            {isUnread ? (
              <VisuallyHidden>{intl.formatMessage(inboxListMessages.unreadLabel)}</VisuallyHidden>
            ) : null}
            {/* Room for the unread dot, a button over the row. */}
            {hasDot ? <Box tagName="span" paddingStart="2u" /> : null}
          </span>
        ) : null}
      </Row>
      <Box display="flex" minWidth="0" alignY="center" spacing="1u" paddingTop="0.25u">
        {chips}
        <TypographyMuted minWidth="0" lineClamp={1}>
          {subtitle}
        </TypographyMuted>
      </Box>
      {footer}
    </Box>
  );
}

function InboxListChip({ tone = "neutral", children }: { tone?: InboxTone; children: ReactNode }) {
  return (
    <Badge intent={INBOX_BADGE_INTENTS[tone]} appearance="muted">
      {children}
    </Badge>
  );
}

const NewRequestListItem = memo(function NewRequestListItem() {
  const intl = useIntl();
  const visual: InboxListItemVisual = {
    typeIcon: UnicornIcon,
    typeIconLabel: intl.formatMessage(inboxListMessages.newRequestTitle),
    badgeClassName: "text-primary",
    tone: "neutral",
  };

  return (
    <div aria-current="page" className={listItemClassName(true)}>
      <InboxListItemAvatar visual={visual}>
        <AvatarFallback>
          <ChatCircleIcon className="size-4" />
        </AvatarFallback>
      </InboxListItemAvatar>
      <InboxListItemContent
        title={<FormattedMessage {...inboxListMessages.newRequestTitle} />}
        subtitle={<FormattedMessage {...inboxListMessages.newRequestPreview} />}
        timestamp=""
        titleWeight="bold"
        showMeta={false}
      />
    </div>
  );
});

function ConversationListSkeleton() {
  return (
    <Rows spacing="1u">
      {Array.from({ length: 5 }).map((_, index) => (
        <Box key={index} display="flex" spacing="1.5u" paddingX="1u" paddingY="1u">
          <Skeleton shape="round" size={8} fixed />
          <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="1u">
            <Row spacing="1u" alignX="spaceBetween" alignY="center">
              <Skeleton height={4} width="3/4" />
              <Skeleton height={3} width={10} />
            </Row>
            <Skeleton height={3} width="full" />
          </Box>
        </Box>
      ))}
    </Rows>
  );
}

const ConversationListItem = memo(function ConversationListItem({
  conversation,
  currentUser,
  href,
  isSelected,
  onSelect,
}: {
  conversation: Conversation;
  currentUser: InboxCurrentUser;
  href?: string;
  isSelected: boolean;
  onSelect: (conversationId: string) => void;
}) {
  const intl = useIntl();
  const participantAvatar = getConversationParticipantAvatar(
    conversation.participantEmail,
    currentUser,
    intl,
  );
  const preview = conversation.lastMessage
    ? stripMarkdown(conversation.lastMessage.text) || conversation.lastMessage.text
    : intl.formatMessage(inboxListMessages.noMessagesYet);
  const visual = getConversationListItemVisual(conversation.source, intl);

  const content = (
    <>
      <InboxListItemAvatar visual={visual}>
        {participantAvatar.imageUrl ? (
          <AvatarImage src={participantAvatar.imageUrl} alt={participantAvatar.alt} />
        ) : null}
        <AvatarFallback>{participantAvatar.label}</AvatarFallback>
      </InboxListItemAvatar>
      <InboxListItemContent
        title={conversation.title}
        subtitle={preview}
        timestamp={<RelativeTime value={conversation.lastMessageAt} format="compact" />}
      />
    </>
  );
  const className = cn(listItemClassName(isSelected), "no-underline");

  return href ? (
    <Link
      href={href}
      aria-current={isSelected ? "page" : undefined}
      data-inbox-row={`conversation:${conversation.id}`}
      onNavigate={() => onSelect(conversation.id)}
      className={className}
    >
      {content}
    </Link>
  ) : (
    <button
      type="button"
      aria-current={isSelected ? "page" : undefined}
      data-inbox-row={`conversation:${conversation.id}`}
      onClick={() => onSelect(conversation.id)}
      className={className}
    >
      {content}
    </button>
  );
});

const NotificationListItem = memo(function NotificationListItem({
  href,
  row,
  isSelected,
  onMarkRead,
  onSelect,
}: {
  href?: string;
  row: Extract<InboxListRow, { kind: "notification" }>;
  isSelected: boolean;
  onMarkRead?: (notificationIds: string[]) => void;
  onSelect: (notificationId: string) => void;
}) {
  const intl = useIntl();
  const { earlier, isUnread } = row;
  const notification = notificationAsOfNow(row.notification);
  const actorName =
    notification.actor?.displayName || intl.formatMessage(inboxNotificationsMessages.someone);
  const secondary = notificationPreviewText(notification, actorName, intl);
  const avatarLabel = actorName.slice(0, 1).toUpperCase() || "?";
  const visual = getNotificationListItemVisual(notification.type, intl);
  const locales = notification.jobId
    ? (notification.payload.targetLocales ?? [])
    : notification.payload.targetLocale
      ? [notification.payload.targetLocale]
      : [];
  const title = notification.jobId
    ? stripTitleLocaleSuffix(notification.payload.issueTitle, locales)
    : notification.payload.issueTitle;
  // Rows about the due date already say it in their subtitle.
  const due =
    notification.jobId && !isDueType(notification.type)
      ? getInboxJobDue(notification.payload.dueAt, intl)
      : null;

  const content = (
    <>
      {notification.actor?.kind === "agent" ? (
        <InboxListItemAvatar visual={visual}>
          <AgentAvatar size="default" />
        </InboxListItemAvatar>
      ) : notification.actor ? (
        <InboxListItemAvatar visual={visual}>
          {notification.actor.avatarUrl ? (
            <AvatarImage src={notification.actor.avatarUrl} alt={actorName} />
          ) : null}
          <AvatarFallback>{avatarLabel}</AvatarFallback>
        </InboxListItemAvatar>
      ) : (
        <InboxListItemToneAvatar visual={visual} />
      )}
      <InboxListItemContent
        title={title}
        subtitle={secondary}
        chips={
          locales.length > 0 || due ? (
            <>
              {locales.slice(0, 2).map((locale) => (
                <InboxLocaleChip key={locale} locale={locale} />
              ))}
              {locales.length > 2 ? <InboxListChip>+{locales.length - 2}</InboxListChip> : null}
              {due ? <InboxListChip tone={due.tone}>{due.label}</InboxListChip> : null}
            </>
          ) : null
        }
        footer={
          earlier.length > 0 ? (
            <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="0.25u">
              <FormattedMessage
                {...inboxListMessages.earlierUpdates}
                values={{ count: earlier.length }}
              />
            </Box>
          ) : null
        }
        timestamp={<RelativeTime value={notification.createdAt} format="compact" />}
        titleWeight={isUnread ? "bold" : "regular"}
        isUnread={isUnread}
        hasDot
      />
    </>
  );

  const className = cn(listItemClassName(isSelected, isUnread), "no-underline");

  const item = href ? (
    <Link
      href={href}
      aria-current={isSelected ? "page" : undefined}
      data-unread={isUnread ? "true" : undefined}
      data-inbox-row={`notification:${notification.id}`}
      onNavigate={() => onSelect(notification.id)}
      className={className}
    >
      {content}
    </Link>
  ) : (
    <button
      type="button"
      aria-current={isSelected ? "page" : undefined}
      data-unread={isUnread ? "true" : undefined}
      data-inbox-row={`notification:${notification.id}`}
      onClick={() => onSelect(notification.id)}
      className={className}
    >
      {content}
    </button>
  );
  return (
    <Box position="relative">
      {item}
      <span className="absolute end-1 top-1.5 flex">
        <UnreadDot
          unread={isUnread}
          onRead={() =>
            onMarkRead?.(
              rowNotifications(row)
                .filter(({ readAt }) => !readAt)
                .map(({ id }) => id),
            )
          }
        />
      </span>
    </Box>
  );
});
