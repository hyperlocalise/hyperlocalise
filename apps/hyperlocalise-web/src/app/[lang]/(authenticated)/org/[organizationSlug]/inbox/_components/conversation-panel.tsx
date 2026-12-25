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
import { useRef, type ReactNode } from "react";
import { ChatCircleDotsIcon, ChatCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import { ChatDockEmptyState } from "@/components/app-shell/chat-dock/chat-dock-empty-state";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { AiSwitchedOffNotice } from "@/components/ai-switch/ai-switched-off-notice";
import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyMuted } from "@/components/ui/typography";
import { useAiFeaturesAccess } from "@/lib/billing/use-ai-features-access";
import { RelativeTime } from "@/components/ui/relative-time";

import { ConversationMessageList } from "./conversation-message-list";
import { conversationPanelMessages } from "./conversation-panel.messages";
import type { ChatComposerSendOptions } from "./inbox-api";
import { InboxPanelErrorBoundary } from "./inbox-panel-error-boundary";
import {
  getSourceLabel,
  getStatusLabel,
  CONVERSATION_STATUS_KINDS,
  type Conversation,
  type ConversationMessage,
  type InboxCurrentUser,
  type LinkedJob,
  type StreamedAssistantMessage,
} from "./inbox-types";
import type { ChatTurnControls } from "./chat-turn-controls";
import { ReplyComposer } from "./reply-composer";
import { HumanApprovalPanel } from "./human-approval-panel";

function InboxAiComposer({
  organizationSlug,
  children,
}: {
  organizationSlug: string;
  children: ReactNode;
}) {
  const access = useAiFeaturesAccess();

  if (access.status === "loading") {
    return null;
  }

  if (access.status === "switched_off" && access.disabledBy) {
    return (
      <Box border="top">
        <Box paddingX="3u" paddingY="1.5u">
          <AiSwitchedOffNotice disabledBy={access.disabledBy} />
        </Box>
      </Box>
    );
  }

  if (access.status === "denied") {
    return (
      <Box border="top">
        <Box paddingX="3u" paddingY="1.5u">
          <UpgradePlanButton organizationSlug={organizationSlug} size="sm" />
        </Box>
      </Box>
    );
  }

  return children;
}

export function ConversationPanel({
  conversation,
  conversationNotFound = false,
  onRetryConversationLoad,
  currentUser,
  draft = "",
  draftProjectId,
  draftRepositoryKey,
  isComposingNew = false,
  isSending,
  isStreaming,
  jobs,
  jobsIsLoading,
  messages,
  messagesIsLoading,
  onDraftChange,
  onDraftProjectChange,
  onDraftRepositoryChange,
  onSendMessage,
  organizationSlug,
  failure,
  streamedAssistant,
  turnControls,
}: {
  conversation: Conversation | undefined;
  /** The conversation asked for does not exist or the reader cannot open it. */
  conversationNotFound?: boolean;
  /** Set when loading the conversation asked for failed: retries the load. */
  onRetryConversationLoad?: () => void;
  currentUser: InboxCurrentUser;
  draft?: string;
  draftProjectId?: string;
  draftRepositoryKey?: string;
  isComposingNew?: boolean;
  isSending: boolean;
  isStreaming: boolean;
  jobs: LinkedJob[];
  jobsIsLoading: boolean;
  messages: ConversationMessage[];
  messagesIsLoading: boolean;
  onDraftChange?: (draft: string) => void;
  onDraftProjectChange?: (projectId: string) => void;
  onDraftRepositoryChange?: (repositoryKey: string) => void;
  onSendMessage: (
    text: string,
    files: File[],
    options?: ChatComposerSendOptions,
  ) => void | Promise<void>;
  organizationSlug: string;
  /** Says that a message was not sent or a reply not stopped. Shown above the message box. */
  failure?: ReactNode;
  streamedAssistant: StreamedAssistantMessage | null;
  /** Stop and queue controls for the conversation's running turn. */
  turnControls?: ChatTurnControls;
}) {
  const intl = useIntl();
  const panelRef = useRef<HTMLElement>(null);

  if (isComposingNew) {
    const composerDisabled = isSending || isStreaming;

    return (
      <Box
        tagName="section"
        ref={panelRef}
        flexSize="fill"
        display="flex"
        height="full"
        flexDirection="column"
        overflow="hidden"
        background="canvas"
      >
        <Box tagName="header" border="bottom">
          <Box paddingX="3u" paddingY="1.5u" display="flex" alignItems="center">
            <Row spacing="1.5u" alignY="center">
              <ChatCircleIcon className="size-5 shrink-0 text-muted-foreground" />
              <Rows spacing="0.5u">
                <Title tagName="h2" typographyRole="section-title" lineClamp={1}>
                  <FormattedMessage {...conversationPanelMessages.newRequestTitle} />
                </Title>
                <TypographyMuted size="xsmall">
                  <FormattedMessage {...conversationPanelMessages.newRequestSubtitle} />
                </TypographyMuted>
              </Rows>
            </Row>
          </Box>
        </Box>

        <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" overflow="hidden">
          <ChatDockEmptyState
            onSelectSuggestion={(prompt) => {
              onDraftChange?.(prompt);
              requestAnimationFrame(() => {
                const textarea = panelRef.current?.querySelector("textarea");
                if (!textarea) {
                  return;
                }
                textarea.focus();
                const cursor = textarea.value.length;
                textarea.setSelectionRange(cursor, cursor);
              });
            }}
          />
          {failure ? (
            <Box paddingX="1.5u" paddingBottom="1.5u">
              <Box centered width="full" maxWidth="detail">
                {failure}
              </Box>
            </Box>
          ) : null}
          <InboxAiComposer organizationSlug={organizationSlug}>
            <InboxPanelErrorBoundary scope="composer" resetKeys={[composerDisabled, draft]}>
              <ReplyComposer
                disabled={composerDisabled}
                draft={draft}
                isStreaming={isStreaming}
                onDraftChange={onDraftChange}
                onSend={onSendMessage}
                organizationSlug={organizationSlug}
                placeholder={intl.formatMessage(chatDockMessages.emptyComposer)}
              />
            </InboxPanelErrorBoundary>
          </InboxAiComposer>
        </Box>
      </Box>
    );
  }

  if (!conversation) {
    if (messagesIsLoading) {
      return <ConversationPanelSkeleton />;
    }

    if (onRetryConversationLoad) {
      return (
        <Box
          tagName="section"
          display="flex"
          height="full"
          minHeight="0"
          minWidth="0"
          flexDirection="column"
          overflow="hidden"
          background="canvas"
          data-testid="conversation-load-failed"
        >
          <LoadError
            frame="none"
            title={<FormattedMessage {...conversationPanelMessages.conversationLoadFailed} />}
            onRetry={onRetryConversationLoad}
          />
        </Box>
      );
    }

    if (conversationNotFound) {
      return (
        <Box
          tagName="section"
          display="flex"
          height="full"
          minHeight="0"
          minWidth="0"
          flexDirection="column"
          overflow="hidden"
          background="canvas"
          data-testid="conversation-not-found"
        >
          <Box
            display="flex"
            flexDirection="column"
            alignItems="center"
            justifyContent="center"
            gap="1u"
            height="full"
            background="canvas"
          >
            <Title tagName="h2" typographyRole="section-title">
              <FormattedMessage {...conversationPanelMessages.conversationNotFoundTitle} />
            </Title>
            <TypographyMuted>
              <FormattedMessage {...conversationPanelMessages.conversationNotFoundDescription} />
            </TypographyMuted>
          </Box>
        </Box>
      );
    }

    return (
      <Box
        tagName="section"
        display="flex"
        height="full"
        minHeight="0"
        minWidth="0"
        flexDirection="column"
        overflow="hidden"
        background="canvas"
      >
        <Box
          display="flex"
          alignItems="center"
          justifyContent="center"
          height="full"
          background="canvas"
        >
          <TypographyMuted>
            <FormattedMessage {...conversationPanelMessages.selectConversation} />
          </TypographyMuted>
        </Box>
      </Box>
    );
  }

  const isChatUi = conversation.source === "chat_ui";
  const isWorkflowApproval = conversation.source === "workflow_approval";
  // With turn controls, messages sent while the agent answers are queued instead of blocked.
  const composerDisabled = isSending || (isStreaming && !turnControls);

  return (
    <Box
      tagName="section"
      flexSize="fill"
      display="flex"
      height="full"
      flexDirection="column"
      overflow="hidden"
      background="canvas"
    >
      <ConversationHeader conversation={conversation} jobs={jobs} jobsIsLoading={jobsIsLoading} />

      <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" overflow="hidden">
        {isWorkflowApproval ? (
          <HumanApprovalPanel interactionId={conversation.id} organizationSlug={organizationSlug} />
        ) : (
          <InboxPanelErrorBoundary
            scope="messages"
            className="min-h-0 flex-1"
            resetKeys={[conversation.id, messages, streamedAssistant?.message]}
          >
            <ConversationMessageList
              conversationId={conversation.id}
              currentUser={currentUser}
              isLoading={messagesIsLoading}
              isStreaming={isStreaming}
              messages={messages}
              onSelectClarificationOption={
                isChatUi && !composerDisabled
                  ? (option) => void onSendMessage(option, [])
                  : undefined
              }
              organizationSlug={organizationSlug}
              streamedAssistant={streamedAssistant}
            />
          </InboxPanelErrorBoundary>
        )}

        {failure ? (
          <Box paddingX="1.5u" paddingBottom="1.5u">
            <Box centered width="full" maxWidth="detail">
              {failure}
            </Box>
          </Box>
        ) : null}
        {isChatUi ? (
          <InboxAiComposer organizationSlug={organizationSlug}>
            <InboxPanelErrorBoundary
              scope="composer"
              resetKeys={[conversation.id, composerDisabled]}
            >
              <ReplyComposer
                key={conversation.id}
                disabled={composerDisabled}
                draft={draft}
                draftProjectId={draftProjectId}
                draftRepositoryKey={draftRepositoryKey}
                isStreaming={isStreaming}
                lockedProjectId={conversation.projectId}
                onDraftChange={onDraftChange}
                onDraftProjectChange={onDraftProjectChange}
                onDraftRepositoryChange={onDraftRepositoryChange}
                onSend={onSendMessage}
                organizationSlug={organizationSlug}
                turnControls={turnControls}
              />
            </InboxPanelErrorBoundary>
          </InboxAiComposer>
        ) : null}
      </Box>
    </Box>
  );
}

function ConversationPanelSkeleton() {
  const intl = useIntl();

  return (
    <Box
      tagName="section"
      flexSize="fill"
      display="flex"
      height="full"
      flexDirection="column"
      overflow="hidden"
      background="canvas"
      aria-busy="true"
      aria-label={intl.formatMessage(conversationPanelMessages.loadingConversation)}
    >
      <Box tagName="header" border="bottom">
        <Box paddingX="3u" paddingY="1.5u">
          <Rows spacing="1u">
            <Skeleton height={5} width={52} />
            <Skeleton height={4} width={36} />
          </Rows>
        </Box>
      </Box>
      <Box
        display="flex"
        minHeight="0"
        flexSize="grow"
        flexDirection="column"
        spacing="2u"
        paddingX="3u"
        paddingY="2u"
      >
        {Array.from({ length: 3 }).map((_, index) => (
          <Row key={index} spacing="1.5u">
            <Skeleton shape="round" size={8} fixed />
            <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="1u">
              <Skeleton height={4} width={24} />
              <Skeleton height={3} width="full" />
              <Skeleton height={3} width="4/5" />
            </Box>
          </Row>
        ))}
      </Box>
    </Box>
  );
}

function ConversationHeader({
  conversation,
  jobs,
  jobsIsLoading,
}: {
  conversation: Conversation;
  jobs: LinkedJob[];
  jobsIsLoading: boolean;
}) {
  const intl = useIntl();

  return (
    <Box tagName="header" border="bottom">
      <Box paddingX="3u" paddingY="1.5u" display="flex" alignItems="center">
        <Row spacing="1.5u" alignY="start">
          <ChatCircleDotsIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <Rows spacing="1u">
            <Title tagName="h2" typographyRole="section-title" lineClamp={1}>
              {conversation.title}
            </Title>
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <Badge variant="secondary">{getSourceLabel(conversation.source, intl)}</Badge>
              <StatusBadge status={CONVERSATION_STATUS_KINDS[conversation.status]}>
                {getStatusLabel(conversation.status, intl)}
              </StatusBadge>
              <Text tagName="span" size="xsmall" tone="subtle">
                <FormattedMessage
                  {...conversationPanelMessages.createdAt}
                  values={{
                    relativeTime: <RelativeTime value={conversation.createdAt} format="compact" />,
                  }}
                />
              </Text>
              {jobsIsLoading ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  <FormattedMessage {...conversationPanelMessages.checkingLinkedJobs} />
                </Text>
              ) : null}
              {!jobsIsLoading && jobs.length > 0 ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...conversationPanelMessages.linkedJobsCount}
                    values={{ count: jobs.length }}
                  />
                </Text>
              ) : null}
            </Row>
          </Rows>
        </Row>
      </Box>
    </Box>
  );
}
