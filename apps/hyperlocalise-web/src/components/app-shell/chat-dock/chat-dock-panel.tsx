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
import { ArrowRightIcon, XIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { observer } from "mobx-react-lite";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { ConversationMessageList } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/conversation-message-list";
import { createInboxApi } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-api";
import type {
  Conversation,
  ConversationMessage,
  InboxCurrentUser,
  StreamedAssistantMessage,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-types";
import { ReplyComposer } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/reply-composer";
import { AiSwitchedOffNotice } from "@/components/ai-switch/ai-switched-off-notice";
import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text, TypographyMuted } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { apiClient } from "@/lib/api-client-instance";
import { useAiFeaturesAccess } from "@/lib/billing/use-ai-features-access";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";

import { ChatDockEmptyState } from "./chat-dock-empty-state";
import { buildChatTurnControls } from "./chat-dock-turn-controls";
import { chatDockMessages } from "./chat-dock.messages";
import { CHAT_DOCK_MAX_CONCURRENT_STREAMS } from "./store/chat-dock-persistence";
import { resolveChatDockMessageProjectId, type ChatDockStore } from "./store/chat-dock-store";
import { getChatStreamController } from "./chat-stream-controllers";

const COLLAPSE_GLYPH = "−";

function messagesQueryKey(conversationId: string) {
  return ["conversation-messages", conversationId] as const;
}

function conversationsQueryKey(organizationSlug: string) {
  return ["conversations", organizationSlug] as const;
}

function buildPlaceholderConversation(tab: {
  id: string;
  title: string;
  isPending: boolean;
}): Conversation {
  const now = new Date().toISOString();
  return {
    id: tab.id,
    title: tab.title,
    source: "chat_ui",
    status: "active",
    projectId: null,
    lastMessageAt: now,
    createdAt: now,
    participantEmail: null,
    lastMessage: null,
  };
}

export const ChatDockPanel = observer(function ChatDockPanel({
  organizationSlug,
  currentUser,
  store,
}: {
  organizationSlug: string;
  currentUser: InboxCurrentUser;
  store: ChatDockStore;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const inboxApi = useMemo(
    () => createInboxApi(apiClient, goSvcClient.conversation, goSvcClient.devTools),
    [goSvcClient],
  );
  const aiFeaturesAccess = useAiFeaturesAccess();
  const tab = store.activeTab;
  const queryClient = useQueryClient();
  const streamController = getChatStreamController(organizationSlug, store);
  const panelRef = useRef<HTMLElement>(null);

  const conversationId = tab && !tab.isPending ? tab.id : "";

  const conversationsQuery = useQuery({
    queryKey: conversationsQueryKey(organizationSlug),
    queryFn: () => inboxApi.listConversations(organizationSlug),
  });

  const messagesQuery = useQuery({
    queryKey: messagesQueryKey(conversationId),
    queryFn: () => inboxApi.listMessages(organizationSlug, conversationId),
    enabled: Boolean(conversationId),
    retry: false,
  });

  useEffect(() => {
    if (!messagesQuery.isError || !tab || tab.isPending) {
      return;
    }

    const message =
      messagesQuery.error instanceof Error
        ? messagesQuery.error.message
        : intl.formatMessage(chatDockMessages.conversationMissing);

    if (/not found|404/i.test(message)) {
      toast.error(intl.formatMessage(chatDockMessages.conversationMissing));
      store.closeTab(tab.id);
    }
  }, [intl, messagesQuery.error, messagesQuery.isError, store, tab]);

  const persistedConversation = conversationsQuery.data?.find(
    (entry) => entry.id === conversationId,
  );
  const conversation =
    persistedConversation ?? (tab ? buildPlaceholderConversation(tab) : undefined);

  useEffect(() => {
    if (conversation && tab && !tab.isPending && conversation.title !== tab.title) {
      store.setTitle(tab.id, conversation.title);
    }
  }, [conversation, store, tab]);

  const startStreamForMessage = useCallback(
    async (input: { conversationId: string; responseToMessageId: string; text: string }) => {
      const result = await streamController.start(input);
      if (!result.started && result.reason === "max_streams") {
        toast.error(
          intl.formatMessage(chatDockMessages.maxStreams, {
            count: CHAT_DOCK_MAX_CONCURRENT_STREAMS,
          }),
        );
      }
    },
    [intl, streamController],
  );

  const messages = messagesQuery.data ?? [];
  const lastMessage = messages.at(-1);

  useEffect(() => {
    if (
      !conversationId ||
      !messagesQuery.isSuccess ||
      lastMessage?.senderType !== "user" ||
      !streamController.shouldAutoTriggerResponse(conversationId, lastMessage.id)
    ) {
      return;
    }

    void startStreamForMessage({
      conversationId,
      responseToMessageId: lastMessage.id,
      text: lastMessage.text,
    });
  }, [
    conversationId,
    lastMessage?.id,
    lastMessage?.senderType,
    lastMessage?.text,
    messagesQuery.isSuccess,
    startStreamForMessage,
    streamController,
  ]);

  const createConversationMutation = useMutation({
    mutationFn: (input: {
      text: string;
      files: File[];
      projectId?: string;
      repositoryFullName?: string;
    }) => inboxApi.createConversation(organizationSlug, input),
  });

  const sendMessageMutation = useMutation({
    mutationFn: (input: {
      text: string;
      files: File[];
      projectId?: string;
      repositoryFullName?: string;
    }) => inboxApi.sendMessage(organizationSlug, conversationId, input),
  });

  const onSendMessage = useCallback(
    async (
      text: string,
      files: File[],
      options?: { projectId?: string; repositoryFullName?: string },
    ) => {
      if (!tab) {
        return;
      }

      // Read now: the person may move to another row before the message is saved.
      const pageContext = store.pageContext;

      // The agent is still answering: hold the message and send it when the turn ends.
      if (!tab.isPending && streamController.isStreaming(tab.id)) {
        store.enqueueMessage(tab.id, { text, files, options, pageContext });
        store.setDraft(tab.id, "");
        return;
      }

      const projectId = resolveChatDockMessageProjectId({
        explicitProjectId: options?.projectId,
        pageContext,
        isPending: tab.isPending,
        conversationProjectId: persistedConversation?.projectId,
      });

      if (tab.isPending) {
        const pendingId = tab.id;
        try {
          store.setLastError(pendingId, null);
          const result = await createConversationMutation.mutateAsync({
            text,
            files,
            projectId,
            repositoryFullName: options?.repositoryFullName,
          });
          streamController.rememberPageContext(result.message?.id, pageContext);
          store.setDraft(pendingId, "");
          const title = text.trim().slice(0, 48) || result.conversation.title || "Chat";
          store.promotePendingTab(pendingId, result.conversation.id, title);
          await queryClient.invalidateQueries({
            queryKey: conversationsQueryKey(organizationSlug),
          });
          await queryClient.invalidateQueries({
            queryKey: messagesQueryKey(result.conversation.id),
          });
        } catch (error) {
          console.error(error);
          store.setLastError(pendingId, intl.formatMessage(chatDockMessages.createFailed));
          toast.error(intl.formatMessage(chatDockMessages.createFailed));
          throw error;
        }
        return;
      }

      try {
        store.setLastError(tab.id, null);
        const sent = await sendMessageMutation.mutateAsync({
          text,
          files,
          projectId,
          repositoryFullName: options?.repositoryFullName,
        });
        streamController.rememberPageContext(sent?.id, pageContext);
        store.setDraft(tab.id, "");
        await queryClient.invalidateQueries({ queryKey: messagesQueryKey(tab.id) });
        await queryClient.invalidateQueries({
          queryKey: conversationsQueryKey(organizationSlug),
        });
      } catch (error) {
        console.error(error);
        store.setLastError(tab.id, intl.formatMessage(chatDockMessages.sendFailed));
        toast.error(intl.formatMessage(chatDockMessages.sendFailed));
        throw error;
      }
    },
    [
      createConversationMutation,
      intl,
      organizationSlug,
      queryClient,
      sendMessageMutation,
      store,
      streamController,
      tab,
      persistedConversation?.projectId,
    ],
  );

  if (!tab) {
    return null;
  }

  const streamedAssistant: StreamedAssistantMessage | null = (() => {
    const snapshot = store.getStreamSnapshot(tab.id);
    // The banner above the messages already says that a reply failed.
    if (!snapshot || (snapshot.status === "error" && !snapshot.aiCreditExhausted)) {
      return null;
    }

    return {
      conversationId: snapshot.conversationId,
      responseToMessageId: snapshot.responseToMessageId,
      message: snapshot.message,
      status: snapshot.status,
      aiCreditExhausted: snapshot.aiCreditExhausted,
    };
  })();

  const isTabStreaming =
    streamController.isStreaming(tab.id) || store.getStreamSnapshot(tab.id)?.status === "streaming";
  // A pending tab has no conversation to queue into yet, so it still waits for the reply.
  const isBusy =
    createConversationMutation.isPending ||
    sendMessageMutation.isPending ||
    (tab.isPending && isTabStreaming);
  const turnControls = tab.isPending
    ? undefined
    : buildChatTurnControls({
        conversationId: tab.id,
        store,
        streamController,
        onEditText: (text) => store.setDraft(tab.id, text),
        onStopFailed: () => toast.error(intl.formatMessage(chatDockMessages.stopFailed)),
      });

  return (
    <section
      ref={panelRef}
      className={cn(
        "fixed inset-x-2 bottom-[calc(var(--app-shell-plan-footer-height)+0.5rem)] z-panel flex h-[min(44rem,calc(100svh-var(--app-shell-plan-footer-height)-1rem))] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-floating [&>div>section]:max-h-full [&>div>section]:overflow-y-auto [&>div>section]:overscroll-contain sm:inset-x-auto sm:end-3 sm:w-[30rem]",
        // Grows up out of the footer tab that opened it. Enter only; closing is instant.
        "origin-bottom transition-[opacity,translate,scale] duration-enter ease-out-quint motion-safe:starting:translate-y-1 motion-safe:starting:scale-98 starting:opacity-0 motion-reduce:transition-opacity sm:origin-bottom-right",
      )}
      aria-label={tab.title}
    >
      <header className="h-12 shrink-0 border-b border-border">
        <Box paddingX="1.5u" display="flex" alignItems="center" height="full">
          <Row spacing="1u" alignY="center">
            <Tooltip whenTruncated>
              <TooltipTrigger
                render={
                  <Text
                    minWidth="0"
                    flexSize="grow"
                    lineClamp={1}
                    size="small"
                    weight="medium"
                    tone="content"
                  />
                }
              >
                {tab.title}
              </TooltipTrigger>
              <TooltipContent>{tab.title}</TooltipContent>
            </Tooltip>
            {!tab.isPending ? (
              <Button
                variant="ghost"
                size="compact"
                className="gap-1 px-2"
                render={<Link href={`/org/${organizationSlug}/inbox/${tab.id}`} />}
              >
                <FormattedMessage {...chatDockMessages.openInInbox} />
                <ArrowRightIcon className="size-3.5 rtl:-scale-x-100" />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={intl.formatMessage(chatDockMessages.collapsePanel)}
              onClick={() => store.setPanelOpen(false)}
            >
              <span aria-hidden className="text-base leading-none">
                {COLLAPSE_GLYPH}
              </span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={intl.formatMessage(chatDockMessages.closeTab)}
              onClick={() => {
                store.closeTab(tab.id);
              }}
            >
              <XIcon className="size-3.5" />
            </Button>
          </Row>
        </Box>
      </header>

      {tab.lastError ? (
        <div className="flex max-h-[25%] flex-col border-b border-border bg-destructive-muted wrap-anywhere">
          <ScrollArea>
            <Box paddingX="1.5u" paddingY="1u">
              <TypographyMuted size="xsmall" tone="critical">
                {tab.lastError}
              </TypographyMuted>
            </Box>
          </ScrollArea>
        </div>
      ) : null}

      <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" overflow="hidden">
        {tab.isPending ? (
          <ChatDockEmptyState
            pageContext={store.pageContext}
            onSelectSuggestion={(prompt) => {
              store.setDraft(tab.id, prompt);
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
        ) : (
          <ConversationMessageList
            conversationId={tab.id}
            currentUser={currentUser}
            isLoading={messagesQuery.isLoading}
            isStreaming={isTabStreaming}
            messages={messages as ConversationMessage[]}
            onSelectClarificationOption={
              isBusy ? undefined : (option) => void onSendMessage(option, [])
            }
            organizationSlug={organizationSlug}
            streamedAssistant={streamedAssistant}
          />
        )}

        {aiFeaturesAccess.disabledBy ? (
          <Box border="top">
            <Box paddingX="1.5u" paddingY="1u">
              <AiSwitchedOffNotice disabledBy={aiFeaturesAccess.disabledBy} />
            </Box>
          </Box>
        ) : aiFeaturesAccess.status === "denied" ? (
          <Box border="top">
            <Box paddingX="1.5u" paddingY="1u">
              <UpgradePlanButton organizationSlug={organizationSlug} size="sm" />
            </Box>
          </Box>
        ) : aiFeaturesAccess.status === "allowed" ? (
          <ReplyComposer
            key={tab.id}
            disabled={isBusy}
            draft={tab.draft}
            initialProjectId={tab.isPending ? (store.pageContext?.projectId ?? null) : null}
            isStreaming={isTabStreaming}
            lockedProjectId={!tab.isPending ? (persistedConversation?.projectId ?? null) : null}
            lockedProjectName={tab.isPending ? (store.pageContext?.projectName ?? null) : null}
            onDraftChange={(nextDraft) => store.setDraft(tab.id, nextDraft)}
            onSend={onSendMessage}
            organizationSlug={organizationSlug}
            placeholder={intl.formatMessage(chatDockMessages.emptyComposer)}
            turnControls={turnControls}
          />
        ) : (
          // Match the empty composer (textarea, tools, padding and borders) while access resolves.
          <Box aria-hidden flexSize="fixed" border="top" padding="1.5u">
            <div className="h-[calc(5.5rem+2px)] rounded-xl border border-border bg-muted-faint" />
          </Box>
        )}
      </Box>
    </section>
  );
});
