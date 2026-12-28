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
import { useIntl } from "react-intl";

import { AiSwitchedOffNotice } from "@/components/ai-switch/ai-switched-off-notice";
import { ChatDockEmptyState } from "@/components/app-shell/chat-dock/chat-dock-empty-state";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { MissingPlanFeature } from "@/components/billing/plan-button";
import { Box } from "@/components/ui/layout/box";
import { useAiFeaturesAccess } from "@/lib/billing/use-ai-features-access";
import type { ChatTurnControls } from "@/packages/inbox/following-conversations/chat-turn-controls";
import type {
  Conversation,
  ConversationMessage,
  InboxCurrentUser,
  LinkedJob,
  SendMessageOptions,
  StreamedAssistantMessage,
} from "@/packages/inbox/following-conversations/conversation";
import {
  ConversationPanel,
  NewRequestPanel,
} from "@/packages/inbox/following-conversations/conversation-panel";

import { HumanApprovalPanel } from "./human-approval-panel";
import { InboxPanelErrorBoundary } from "./inbox-panel-error-boundary";
import { WorkspaceConversationMessageList } from "./workspace-conversation-message-list";
import { WorkspaceReplyComposer } from "./workspace-reply-composer";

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
          <MissingPlanFeature
            organizationSlug={organizationSlug}
            feature="ai_features"
            icon={<UnicornIcon />}
          />
        </Box>
      </Box>
    );
  }

  return children;
}

/** A conversation, or a new request, with what the workspace's plan and AI settings allow. */
export function WorkspaceConversationPanel({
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
    options?: SendMessageOptions,
  ) => void | Promise<void>;
  organizationSlug: string;
  /** Says that a message was not sent or a reply not stopped. Shown above the message box. */
  failure?: ReactNode;
  streamedAssistant: StreamedAssistantMessage | null;
  /** Stop and queue controls for the conversation's running turn. */
  turnControls?: ChatTurnControls;
}) {
  const intl = useIntl();

  if (isComposingNew) {
    const composerDisabled = isSending || isStreaming;

    return (
      <NewRequestPanel
        failure={failure}
        onDraftChange={(next) => onDraftChange?.(next)}
        renderIntro={(suggest) => <ChatDockEmptyState onSelectSuggestion={suggest} />}
        composer={
          <InboxAiComposer organizationSlug={organizationSlug}>
            <InboxPanelErrorBoundary scope="composer" resetKeys={[composerDisabled, draft]}>
              <WorkspaceReplyComposer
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
        }
      />
    );
  }

  const isChatUi = conversation?.source === "chat_ui";
  // With turn controls, messages sent while the agent answers are queued instead of blocked.
  const composerDisabled = isSending || (isStreaming && !turnControls);

  return (
    <ConversationPanel
      conversation={conversation}
      conversationNotFound={conversationNotFound}
      failure={failure}
      isLoading={messagesIsLoading}
      jobs={jobs}
      jobsIsLoading={jobsIsLoading}
      onRetryConversationLoad={onRetryConversationLoad}
      composer={
        isChatUi ? (
          <InboxAiComposer organizationSlug={organizationSlug}>
            <InboxPanelErrorBoundary
              scope="composer"
              resetKeys={[conversation.id, composerDisabled]}
            >
              <WorkspaceReplyComposer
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
        ) : null
      }
    >
      {!conversation ? null : conversation.source === "workflow_approval" ? (
        <HumanApprovalPanel interactionId={conversation.id} organizationSlug={organizationSlug} />
      ) : (
        <InboxPanelErrorBoundary
          scope="messages"
          className="min-h-0 flex-1"
          resetKeys={[conversation.id, messages, streamedAssistant?.message]}
        >
          <WorkspaceConversationMessageList
            conversationId={conversation.id}
            currentUser={currentUser}
            isLoading={messagesIsLoading}
            isStreaming={isStreaming}
            messages={messages}
            onSelectClarificationOption={
              isChatUi && !composerDisabled ? (option) => void onSendMessage(option, []) : undefined
            }
            organizationSlug={organizationSlug}
            streamedAssistant={streamedAssistant}
          />
        </InboxPanelErrorBoundary>
      )}
    </ConversationPanel>
  );
}
