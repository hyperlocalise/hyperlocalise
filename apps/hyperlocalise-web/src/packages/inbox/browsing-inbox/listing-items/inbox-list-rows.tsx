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
import { ChatCircleIcon } from "@phosphor-icons/react";
import { createElement, memo, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { DueDate } from "@/components/ui/due-date";
import { IconTile } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RelativeTime } from "@/components/ui/relative-time";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyMuted, TypographySmall } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { stripMarkdown } from "@/lib/markdown/strip-markdown";
import { cn } from "@/lib/primitives/cn";
import {
  getConversationParticipantAvatar,
  type Conversation,
  type InboxCurrentUser,
} from "@/packages/inbox/following-conversations/conversation";
import { isDueType } from "@/packages/inbox/following-updates/inbox-updates";
import { UnreadDot } from "@/packages/inbox/following-updates/unread-dot";

import {
  notificationAsOfNow,
  rowNotifications,
  stripTitleLocaleSuffix,
  type InboxListRow,
} from "../inbox-list-grouping";
import {
  getConversationListItemVisual,
  getNotificationListItemVisual,
  INBOX_BADGE_INTENTS,
  INBOX_ICON_TILE_TONES,
  INBOX_TONE_CLASS_NAMES,
  type InboxListItemVisual,
  type InboxTone,
} from "../inbox-list-item-visuals";
import { inboxListMessages } from "../inbox-list.messages";
import { InboxLocaleChip } from "../inbox-locale-chip";
import { notificationPreviewText } from "../inbox-notification-preview";
import { inboxNotificationsMessages } from "../inbox-notifications.messages";
import type { RenderInboxItemLink } from "../inbox-selection";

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

export const NewRequestListItem = memo(function NewRequestListItem() {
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

export function InboxListSkeleton() {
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

export const ConversationListItem = memo(function ConversationListItem({
  conversation,
  currentUser,
  renderLink,
  isSelected,
  onSelect,
}: {
  conversation: Conversation;
  currentUser: InboxCurrentUser;
  renderLink?: RenderInboxItemLink;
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

  return renderLink ? (
    renderLink(
      { kind: "conversation", id: conversation.id },
      {
        "aria-current": isSelected ? "page" : undefined,
        "data-inbox-row": `conversation:${conversation.id}`,
        onNavigate: () => onSelect(conversation.id),
        className,
        children: content,
      },
    )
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

export const NotificationListItem = memo(function NotificationListItem({
  renderLink,
  row,
  isSelected,
  onMarkRead,
  onSelect,
}: {
  renderLink?: RenderInboxItemLink;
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
      ? (notification.payload.dueAt ?? null)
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
              {due ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  <DueDate value={due} showTooltip={false} />
                </Text>
              ) : null}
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

  const item = renderLink ? (
    renderLink(
      { kind: "notification", id: notification.id },
      {
        "aria-current": isSelected ? "page" : undefined,
        "data-unread": isUnread ? "true" : undefined,
        "data-inbox-row": `notification:${notification.id}`,
        onNavigate: () => onSelect(notification.id),
        className,
        children: content,
      },
    )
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
