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
import { PageHeaderTitle } from "@/components/ui/page-header";
import { isStringComment } from "@/components/app-shell/inbox-bell/inbox-updates";
import { inboxListMessages } from "./inbox-list.messages";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";

import type { ChatTurnControls } from "./chat-turn-controls";
import { ConversationPanel } from "./conversation-panel";
import { inboxChatSplitPaneClassName } from "./inbox-chat-split-pane";
import type { ChatComposerSendOptions } from "./inbox-api";
import { InboxIssuePanel } from "./inbox-issue-panel";
import {
  InboxList,
  notificationPreviewText,
  type InboxItemHref,
  type InboxListItemSelection,
  type InboxSelection,
} from "./inbox-list";
import type { InboxListFilters } from "./inbox-list-filters";
import { InboxNotificationUnavailablePanel } from "./inbox-notification-unavailable-panel";
import { InboxPanelErrorBoundary } from "./inbox-panel-error-boundary";
import { InboxApprovalPanel } from "./inbox-approval-panel";
import { InboxGlossaryProposalPanel } from "./glossary-proposal-notification";
import { InboxQaNotificationPanel } from "./inbox-qa-notification-panel";
import {
  InboxJobNotificationPanel,
  InboxGlossaryReviewPanel,
  InboxGuidelineSourceFailedPanel,
  InboxRunFailedNotificationPanel,
  InboxSourceChangedNotificationPanel,
  InboxStringCommentNotificationPanel,
} from "./inbox-subject-notification-panels";
import type { InboxIssueNotification } from "./inbox-notifications-api";
import { relatedJobNotifications } from "./inbox-list-grouping";
import { inboxNotificationsMessages } from "./inbox-notifications.messages";
import type {
  Conversation,
  ConversationMessage,
  InboxCurrentUser,
  LinkedJob,
  StreamedAssistantMessage,
} from "./inbox-types";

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
    options?: ChatComposerSendOptions,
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
      <div className={inboxChatSplitPaneClassName(isSparseInbox)}>
        <InboxPanelErrorBoundary
          scope="list"
          className="max-h-[40svh] min-h-0 shrink-0 lg:h-full lg:max-h-none lg:shrink"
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
            itemHref={itemHref}
            savedViews={savedViews}
            selection={selection}
            unreadNotificationCount={unreadNotificationCount}
          />
        </InboxPanelErrorBoundary>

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
                ) : selectedNotification.type === "glossary_proposals_waiting" ? (
                  <InboxGlossaryReviewPanel
                    notification={selectedNotification}
                    organizationSlug={organizationSlug}
                  />
                ) : selectedNotification.glossaryId ? (
                  <InboxGlossaryProposalPanel
                    notification={selectedNotification}
                    organizationSlug={organizationSlug}
                  />
                ) : selectedNotification.payload.interactionId ? (
                  <InboxApprovalPanel
                    notification={selectedNotification}
                    organizationSlug={organizationSlug}
                  />
                ) : selectedNotification.type === "run_failed" ? (
                  <InboxRunFailedNotificationPanel
                    notification={selectedNotification}
                    organizationSlug={organizationSlug}
                  />
                ) : selectedNotification.type === "guideline_source_failed" ? (
                  <InboxGuidelineSourceFailedPanel
                    notification={selectedNotification}
                    organizationSlug={organizationSlug}
                  />
                ) : selectedNotification.type === "source_changed" ? (
                  <InboxSourceChangedNotificationPanel
                    notification={selectedNotification}
                    organizationSlug={organizationSlug}
                  />
                ) : isStringComment(selectedNotification) ? (
                  <InboxStringCommentNotificationPanel
                    notification={selectedNotification}
                    organizationSlug={organizationSlug}
                    summary={notificationPreviewText(
                      selectedNotification,
                      selectedNotification.actor?.displayName ||
                        intl.formatMessage(inboxNotificationsMessages.someone),
                      intl,
                    )}
                  />
                ) : selectedNotification.jobId ? (
                  <InboxJobNotificationPanel
                    notification={selectedNotification}
                    related={relatedJobNotifications(notifications, selectedNotification)}
                    organizationSlug={organizationSlug}
                  />
                ) : (
                  <InboxQaNotificationPanel
                    notification={selectedNotification}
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
                <InboxNotificationUnavailablePanel onRetry={onRetrySelectedNotification} />
              )
            ) : (
              <ConversationPanel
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
      </div>
    </main>
  );
}

function InboxIssuePanelSkeleton() {
  return (
    <div className="grid h-full min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden md:grid-cols-[minmax(0,1fr)_22rem] md:grid-rows-none">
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
      <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto border-t border-border bg-muted-faint px-4 py-5 md:border-t-0 md:border-s">
        <Skeleton height={8} width="full" />
        <Skeleton height={7} width={24} align="end" />
        <Skeleton height={7} width={20} align="end" />
        <Skeleton height={7} width={28} align="end" />
      </aside>
    </div>
  );
}
