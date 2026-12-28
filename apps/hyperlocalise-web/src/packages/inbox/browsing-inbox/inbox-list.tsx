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
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Text, TypographyMuted } from "@/components/ui/typography";
import { EmptyDescription } from "@/components/ui/empty";
import { NothingFound } from "@/components/ui/nothing-found";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";
import type {
  Conversation,
  InboxCurrentUser,
} from "@/packages/inbox/following-conversations/conversation";
import { inboxBellMessages } from "@/packages/inbox/following-updates/inbox-bell.messages";
import {
  InboxViewSwitch,
  type InboxView,
} from "@/packages/inbox/following-updates/inbox-view-switch";

import { InboxListToolbar } from "./filtering-items/inbox-list-toolbar";
import {
  DEFAULT_INBOX_LIST_FILTERS,
  filterInboxIndexItems,
  isInboxListFiltersActive,
  type InboxIndexItem,
  type InboxListFilters,
} from "./inbox-list-filters";
import {
  buildInboxIndexItems,
  groupInboxIndexItems,
  rowNotifications,
  sectionInboxRows,
  type InboxListRow,
  type InboxListSection,
  type InboxListSectionId,
} from "./inbox-list-grouping";
import { inboxListMessages } from "./inbox-list.messages";
import type { InboxIssueNotification } from "./inbox-notification";
import { inboxNotificationsMessages } from "./inbox-notifications.messages";
import {
  rowContainsSelection,
  rowSelection,
  type InboxListItemSelection,
  type InboxSelection,
  type RenderInboxItemLink,
} from "./inbox-selection";
import {
  ConversationListItem,
  InboxListSkeleton,
  NewRequestListItem,
  NotificationListItem,
} from "./listing-items/inbox-list-rows";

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
  renderItemLink,
  savedViews,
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
  /** The link of a row. Without it rows are buttons. */
  renderItemLink?: RenderInboxItemLink;
  /** The person's saved views, above the filters they hold. */
  savedViews?: ReactNode;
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
    <section className="flex h-full min-h-0 flex-col overflow-hidden border-border lg:border-e">
      <InboxListToolbar
        filters={filters}
        savedViews={savedViews}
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
            <InboxListSkeleton />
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
              {filtersActive && isFilteredEmpty ? (
                <NothingFound
                  things="inbox"
                  size="compact"
                  isFiltered
                  onClearFilters={() => setFilters(DEFAULT_INBOX_LIST_FILTERS)}
                  details={
                    hasMoreNotifications ? (
                      <EmptyDescription>
                        <FormattedMessage {...inboxListMessages.filterEmptyHasMore} />
                      </EmptyDescription>
                    ) : null
                  }
                />
              ) : (
                <TypographyMuted>
                  <FormattedMessage {...inboxNotificationsMessages.empty} />
                </TypographyMuted>
              )}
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
                        renderLink={renderItemLink}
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
                        renderLink={renderItemLink}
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
