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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useCallback, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { BackIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { useRoomBeside } from "@/components/ui/side-panel";
import { PageHeaderTitle } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { InboxList } from "@/packages/inbox/browsing-inbox/inbox-list";
import type { InboxListFilters } from "@/packages/inbox/browsing-inbox/inbox-list-filters";
import { inboxListMessages } from "@/packages/inbox/browsing-inbox/inbox-list.messages";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import type {
  InboxListItemSelection,
  InboxSelection,
  RenderInboxItemLink,
} from "@/packages/inbox/browsing-inbox/inbox-selection";
import type { ChatTurnControls } from "@/packages/inbox/following-conversations/chat-turn-controls";
import type {
  Conversation,
  ConversationMessage,
  InboxCurrentUser,
  LinkedJob,
  SendMessageOptions,
  StreamedAssistantMessage,
} from "@/packages/inbox/following-conversations/conversation";
import { NotificationUnavailablePanel } from "@/packages/inbox/reading-updates/notification-unavailable-panel";

import { inboxChatSplitPaneClassName } from "./inbox-chat-split-pane";
import { InboxIssuePanel } from "./inbox-issue-panel";
import { InboxNotificationPanel } from "./inbox-notification-panel";
import { InboxPanelErrorBoundary } from "./inbox-panel-error-boundary";
import { WorkspaceConversationPanel } from "./workspace-conversation-panel";

export type InboxItemHref = (item: InboxListItemSelection) => string;

export function InboxPageView({
  conversations,
  conversationsIsError,
  conversationsIsLoading,
  currentUser,
  draft = "",
  draftProjectId,
  draftRepositoryKey,
  filters,
  hasMoreNotifications,
  isLoadingMoreNotifications,
  isSending,
  isSparseInbox,
  isStreaming,
  jobs,
  jobsIsLoading,
  messages,
  messagesIsLoading,
  selectedConversationNotFound = false,
  onRetrySelectedConversation,
  itemHref,
  listHref,
  itemOpen: itemOpenProp,
  notifications,
  notificationsIsError,
  notificationsIsLoading,
  onDraftChange,
  onDraftProjectChange,
  onDraftRepositoryChange,
  onFiltersChange,
  onLoadMoreNotifications,
  onMarkAllRead,
  onMarkRead,
  onSelectItem,
  onDeletedQuery,
  canDeleteQueries = false,
  onSendMessage,
  organizationSlug,
  selectedConversation,
  selectedNotification,
  selectedNotificationIsLoading,
  onRetrySelectedNotification,
  savedViews,
  selection,
  chatFailure,
  streamedAssistant,
  turnControls,
  unreadNotificationCount,
}: {
  conversations: Conversation[];
  conversationsIsError: boolean;
  conversationsIsLoading: boolean;
  currentUser: InboxCurrentUser;
  draft?: string;
  draftProjectId?: string;
  draftRepositoryKey?: string;
  filters?: InboxListFilters;
  hasMoreNotifications: boolean;
  isLoadingMoreNotifications: boolean;
  isSending: boolean;
  isSparseInbox: boolean;
  isStreaming: boolean;
  jobs: LinkedJob[];
  jobsIsLoading: boolean;
  messages: ConversationMessage[];
  messagesIsLoading: boolean;
  /** The conversation in the URL does not exist or the reader cannot open it. */
  selectedConversationNotFound?: boolean;
  /** Set when loading the conversation in the URL failed: retries the load. */
  onRetrySelectedConversation?: () => void;
  itemHref?: InboxItemHref;
  /** The way back to the list, where the open item is a page of its own. */
  listHref?: string;
  /**
   * Somebody chose the item. Below `lg` it then takes the list's place. False while the first item
   * is only shown because there is room for it.
   */
  itemOpen?: boolean;
  notifications: InboxIssueNotification[];
  notificationsIsError: boolean;
  notificationsIsLoading: boolean;
  onDraftChange?: (draft: string) => void;
  onDraftProjectChange?: (projectId: string) => void;
  onDraftRepositoryChange?: (repositoryKey: string) => void;
  onFiltersChange?: (filters: InboxListFilters) => void;
  onLoadMoreNotifications: () => void;
  onMarkAllRead: () => void;
  onMarkRead?: (notificationIds: string[]) => void;
  onSelectItem: (selection: InboxListItemSelection) => void;
  onDeletedQuery?: () => void;
  canDeleteQueries?: boolean;
  onSendMessage: (
    text: string,
    files: File[],
    options?: SendMessageOptions,
  ) => void | Promise<void>;
  organizationSlug: string;
  selectedConversation: Conversation | undefined;
  selectedNotification: InboxIssueNotification | undefined;
  selectedNotificationIsLoading: boolean;
  /** Set when loading the notification in the URL failed: retries the load. */
  onRetrySelectedNotification?: () => void;
  turnControls?: ChatTurnControls;
  /** The person's saved views of the list. */
  savedViews?: ReactNode;
  selection: InboxSelection;
  /** Says that a message was not sent, above the message box. */
  chatFailure?: ReactNode;
  streamedAssistant: StreamedAssistantMessage | null;
  unreadNotificationCount: number;
}) {
  const intl = useIntl();
  const room = useRoomBeside();
  const itemOpen = itemOpenProp ?? Boolean(selection);
  // Kept between renders, because the list renders again only when its props change.
  const renderItemLink: RenderInboxItemLink = useCallback(
    (item, props) => <OrgNavLink {...props} href={itemHref?.(item) ?? ""} />,
    [itemHref],
  );
  const listIsLoading = conversationsIsLoading || notificationsIsLoading;
  const listIsError = conversationsIsError || notificationsIsError;
  const selectionKey =
    selection?.kind === "conversation"
      ? `conversation:${selection.id}`
      : selection?.kind === "notification"
        ? `notification:${selection.id}`
        : selection?.kind === "new"
          ? "new"
          : "none";

  return (
    <main
      data-organization={organizationSlug}
      className="-mx-4 -my-5 flex h-[var(--app-shell-content-height)] min-h-0 flex-col overflow-hidden bg-background text-foreground sm:-mx-6 lg:-mx-8"
    >
      <PageHeaderTitle visibility="shell">
        {intl.formatMessage(inboxListMessages.pageTitle)}
      </PageHeaderTitle>
      <div className={inboxChatSplitPaneClassName({ isSparseInbox, itemOpen })}>
        <InboxPanelErrorBoundary
          scope="list"
          className="h-full min-h-0"
          resetKeys={[conversations.length, notifications.length]}
        >
          <InboxList
            conversations={conversations}
            currentUser={currentUser}
            filters={filters}
            hasMoreNotifications={hasMoreNotifications}
            isError={listIsError}
            isLoading={listIsLoading}
            isLoadingMoreNotifications={isLoadingMoreNotifications}
            notifications={notifications}
            onFiltersChange={onFiltersChange}
            onLoadMoreNotifications={onLoadMoreNotifications}
            onMarkAllRead={onMarkAllRead}
            onMarkRead={onMarkRead}
            onSelectItem={onSelectItem}
            renderItemLink={itemHref ? renderItemLink : undefined}
            savedViews={savedViews}
            selection={room || itemOpen ? selection : null}
            unreadNotificationCount={unreadNotificationCount}
          />
        </InboxPanelErrorBoundary>

        {room || itemOpen ? (
          <InboxPanelErrorBoundary
            scope="messages"
            className="min-h-0 min-w-0 flex-1"
            resetKeys={[selectionKey]}
          >
            <Box
              key={selectionKey}
              flexSize="fill"
              display="flex"
              height="full"
              flexDirection="column"
            >
              {listHref ? (
                <Box hideAbove="large" border="bottom" paddingX="1.5u" paddingY="0.5u">
                  <Button variant="ghost" size="sm" render={<OrgNavLink href={listHref} />}>
                    <BackIcon />
                    {intl.formatMessage(inboxListMessages.pageTitle)}
                  </Button>
                </Box>
              ) : null}
              {selection?.kind === "notification" ? (
                selectedNotification ? (
                  selectedNotification.issueId ? (
                    <InboxIssuePanel
                      organizationSlug={organizationSlug}
                      projectId={selectedNotification.projectId}
                      issueId={selectedNotification.issueId}
                      canDelete={canDeleteQueries}
                      onDeleted={onDeletedQuery}
                    />
                  ) : (
                    <InboxNotificationPanel
                      notification={selectedNotification}
                      notifications={notifications}
                      organizationSlug={organizationSlug}
                    />
                  )
                ) : selectedNotificationIsLoading ? (
                  <Box
                    tagName="section"
                    display="flex"
                    height="full"
                    minHeight="0"
                    flexSize="grow"
                    flexDirection="column"
                    overflow="hidden"
                    aria-busy="true"
                    aria-label={intl.formatMessage(inboxNotificationsMessages.issuePanelLoading)}
                  >
                    <InboxIssuePanelSkeleton />
                  </Box>
                ) : (
                  <NotificationUnavailablePanel onRetry={onRetrySelectedNotification} />
                )
              ) : (
                <WorkspaceConversationPanel
                  conversation={selectedConversation}
                  conversationNotFound={selectedConversationNotFound}
                  onRetryConversationLoad={onRetrySelectedConversation}
                  currentUser={currentUser}
                  draft={draft}
                  draftProjectId={draftProjectId}
                  draftRepositoryKey={draftRepositoryKey}
                  isComposingNew={selection?.kind === "new"}
                  isSending={isSending}
                  isStreaming={isStreaming}
                  jobs={jobs}
                  jobsIsLoading={jobsIsLoading}
                  messages={messages}
                  messagesIsLoading={messagesIsLoading}
                  onDraftChange={onDraftChange}
                  onDraftProjectChange={onDraftProjectChange}
                  onDraftRepositoryChange={onDraftRepositoryChange}
                  onSendMessage={onSendMessage}
                  organizationSlug={organizationSlug}
                  failure={chatFailure}
                  streamedAssistant={streamedAssistant}
                  turnControls={turnControls}
                />
              )}
            </Box>
          </InboxPanelErrorBoundary>
        ) : null}
      </div>
    </main>
  );
}

function InboxIssuePanelSkeleton() {
  return (
    <div className="grid h-full min-h-0 flex-1 overflow-hidden xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Box
        display="flex"
        minHeight="0"
        flexDirection="column"
        spacing="2u"
        overflow="scrollY"
        paddingX="3u"
        paddingY="2u"
      >
        <Skeleton height={8} width="2/3" />
        <Skeleton height={40} width="full" />
        <Skeleton height={24} width="full" />
      </Box>
      <aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto border-s border-border bg-muted-faint px-4 py-5 xl:flex">
        <Skeleton height={8} width="full" />
        <Skeleton height={7} width={24} align="end" />
        <Skeleton height={7} width={20} align="end" />
        <Skeleton height={7} width={28} align="end" />
      </aside>
    </div>
  );
}
