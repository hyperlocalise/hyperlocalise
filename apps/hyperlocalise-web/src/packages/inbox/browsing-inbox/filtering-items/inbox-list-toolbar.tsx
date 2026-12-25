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
import { ChecksIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { ChatIcon, InboxIcon, UrgentIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { getSourceLabel } from "@/packages/inbox/following-conversations/conversation";
import { IssuePriorityIcon } from "@/packages/queries/tracking-queries/issue-priority-icon";

import {
  INBOX_CONVERSATION_TYPE_FILTERS,
  INBOX_NOTIFICATION_TYPE_FILTERS,
  INBOX_PRIORITY_FILTERS,
  INBOX_READ_FILTERS,
  type InboxListFilters,
  type InboxPriorityFilter,
  type InboxTypeFilter,
} from "../inbox-list-filters";
import { inboxListMessages } from "../inbox-list.messages";
import { inboxNotificationsMessages } from "../inbox-notifications.messages";

const readFilterMessage = {
  all: inboxListMessages.filterReadAll,
  unread: inboxListMessages.filterReadUnread,
  read: inboxListMessages.filterReadRead,
} as const;

function inboxTypeFilterLabel(type: Exclude<InboxTypeFilter, "all">, intl: IntlShape): string {
  switch (type) {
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
    case "guidelines":
      return intl.formatMessage(inboxListMessages.filterTypeGuidelines);
    case "approvals":
      return intl.formatMessage(inboxListMessages.filterTypeApprovals);
    case "automations":
      return intl.formatMessage(inboxListMessages.filterTypeAutomations);
    case "workspace":
      return intl.formatMessage(inboxListMessages.filterTypeWorkspace);
    default:
      return assertNever(type);
  }
}

function inboxPriorityFilterLabel(
  priority: Exclude<InboxPriorityFilter, "all">,
  intl: IntlShape,
): string {
  switch (priority) {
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

type InboxFilterField = "conversations" | "notifications" | "priority";

function inboxFilterCategories(intl: IntlShape): ViewToolbarFilterCategory<InboxFilterField>[] {
  const typeOption = (type: Exclude<InboxTypeFilter, "all">) => ({
    value: type,
    label: inboxTypeFilterLabel(type, intl),
  });
  return [
    {
      id: "notifications",
      label: intl.formatMessage(inboxListMessages.filterTypeGroupNotifications),
      icon: <InboxIcon className="size-4" aria-hidden />,
      choice: "one",
      options: INBOX_NOTIFICATION_TYPE_FILTERS.map(typeOption),
    },
    {
      id: "conversations",
      label: intl.formatMessage(inboxListMessages.filterTypeGroupConversations),
      icon: <ChatIcon className="size-4" aria-hidden />,
      choice: "one",
      options: INBOX_CONVERSATION_TYPE_FILTERS.map(typeOption),
    },
    {
      id: "priority",
      label: intl.formatMessage(inboxListMessages.filterPriority),
      icon: <UrgentIcon className="size-4" aria-hidden />,
      choice: "one",
      options: INBOX_PRIORITY_FILTERS.flatMap((priority) =>
        priority === "all"
          ? []
          : [
              {
                value: priority,
                label: inboxPriorityFilterLabel(priority, intl),
                icon: <IssuePriorityIcon priority={priority} size="sm" />,
              },
            ],
      ),
    },
  ];
}

export function InboxListToolbar({
  filters,
  savedViews,
  viewSwitch,
  onFiltersChange,
  onMarkAllRead,
}: {
  filters: InboxListFilters;
  savedViews?: ReactNode;
  viewSwitch: ReactNode;
  onFiltersChange: (filters: InboxListFilters) => void;
  onMarkAllRead?: () => void;
}) {
  const intl = useIntl();
  const categories = inboxFilterCategories(intl);
  const isConversationType = INBOX_CONVERSATION_TYPE_FILTERS.some((type) => type === filters.type);
  const types = filters.type === "all" ? [] : [filters.type];
  const selectedValues = {
    conversations: isConversationType ? types : [],
    notifications: isConversationType ? [] : types,
    priority: filters.priority === "all" ? [] : [filters.priority],
  };
  const activeFilters = activeFiltersOf(categories, selectedValues);
  // An item is a conversation or a notification, so choosing one kind replaces the other.
  const setFilter = (field: InboxFilterField, value: string) =>
    onFiltersChange(
      field === "priority"
        ? { ...filters, priority: value as InboxPriorityFilter }
        : { ...filters, type: value as InboxTypeFilter },
    );
  const onToggleValue = (field: InboxFilterField, value: string) =>
    setFilter(field, selectedValues[field][0] === value ? "all" : value);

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
      {savedViews}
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

                onClick={() => onFiltersChange({ ...filters, read })}
              >
                <FormattedMessage {...readFilterMessage[read]} />
              </Button>
            );
          })}
        </Row>
        <Box pushToEnd>
          <ViewToolbarFilterMenu<InboxFilterField>
            categories={categories}
            selectedValues={selectedValues}
            onToggleValue={onToggleValue}
            activeCount={activeFilters.length}
          />
        </Box>
      </Row>
      <ViewToolbarActiveFilters<InboxFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selectedValues}
        onToggleValue={onToggleValue}
        onRemove={(field) => setFilter(field, "all")}
        onClearAll={() => onFiltersChange({ ...filters, priority: "all", type: "all" })}
        variant="page"
      />
    </Box>
  );
}
