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
import { useEffect, useLayoutEffect, useRef } from "react";
import { observer } from "mobx-react-lite";
import { ChatCircleIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { createInboxApi } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-api";
import type { InboxCurrentUser } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-types";
import { FooterLabel } from "@/components/app-shell/footer-label";
import { AiFeatureAction } from "@/components/billing/ai-feature-action";
import { Button } from "@/components/ui/button";
import { useAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { apiClient } from "@/lib/api-client-instance";
import { toast } from "sonner";
import {
  disposeChatStreamController,
  getChatStreamController,
} from "@/components/app-shell/chat-dock/chat-stream-controllers";

import { chatDockMessages } from "./chat-dock.messages";
import { ChatDockPanel } from "./chat-dock-panel";
import { ChatDockTabBar } from "./chat-dock-tab-bar";

/** Sends queued follow-ups. Sending a message is a Hono route, so no go-svc reads are needed. */
const queuedMessageApi = createInboxApi(apiClient);

/** Query flag used by `/chat` redirects to open a new dock tab once. */
export const NEW_REQUEST_QUERY_PARAM = "newRequest";

function messagesQueryKey(conversationId: string) {
  return ["conversation-messages", conversationId] as const;
}

function conversationsQueryKey(organizationSlug: string) {
  return ["conversations", organizationSlug] as const;
}

function consumeNewRequestQueryParam() {
  if (typeof window === "undefined") {
    return false;
  }

  const url = new URL(window.location.href);
  if (url.searchParams.get(NEW_REQUEST_QUERY_PARAM) !== "1") {
    return false;
  }

  url.searchParams.delete(NEW_REQUEST_QUERY_PARAM);
  const search = url.searchParams.toString();
  window.history.replaceState(null, "", `${url.pathname}${search ? `?${search}` : ""}${url.hash}`);
  return true;
}

/** Shell-lifetime setup: hydrate and stream manager. Mount once in the footer. */
export const ChatDockBridge = observer(function ChatDockBridge({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const store = useAppShellStore();
  const { chatDock } = store;
  const queryClient = useQueryClient();
  const intl = useIntl();
  const intlRef = useRef(intl);
  intlRef.current = intl;

  useLayoutEffect(() => {
    if (!organizationSlug) {
      return;
    }

    const previousSlug = chatDock.organizationSlug;
    if (previousSlug && previousSlug !== organizationSlug) {
      disposeChatStreamController(previousSlug);
    }

    chatDock.setOrganizationSlug(organizationSlug);
    const streamController = getChatStreamController(organizationSlug, chatDock);
    streamController.setOnStreamFinished(async (conversationId, info) => {
      // invalidateQueries marks cache stale even when observers are unmounted; refetchQueries
      // (type: 'active') would silently skip and leave pre-stream messages until staleTime.
      await queryClient.invalidateQueries({ queryKey: messagesQueryKey(conversationId) });
      await queryClient.invalidateQueries({ queryKey: conversationsQueryKey(organizationSlug) });
      // The server saves no message for a failed reply, so its snapshot is all that says so. The
      // next message replaces it.
      if (chatDock.getStreamSnapshot(conversationId)?.status !== "error") {
        chatDock.clearStreamSnapshot(conversationId);
      }

      // A stopped turn holds the queue; the user sends or edits the queued messages themselves.
      if (info.cancelled) {
        return;
      }

      const next = chatDock.shiftQueuedMessage(conversationId);
      if (!next) {
        return;
      }

      try {
        const sent = await queuedMessageApi.sendMessage(organizationSlug, conversationId, {
          text: next.text,
          files: next.files,
          ...next.options,
        });
        streamController.rememberPageContext(sent?.id, next.pageContext);
        await queryClient.invalidateQueries({ queryKey: messagesQueryKey(conversationId) });
        if (sent) {
          // Not awaited: this handler runs inside the previous stream's cleanup.
          void streamController.start({
            conversationId,
            responseToMessageId: sent.id,
            text: sent.text,
          });
        }
      } catch (error) {
        console.error(error);
        chatDock.requeueMessageFirst(conversationId, next);
        const message = intlRef.current.formatMessage(chatDockMessages.queuedSendFailed);
        chatDock.setLastError(conversationId, message);
        // The dock shows it above the message box. A closed dock or another chat can't.
        if (!chatDock.panelOpen || chatDock.activeTabId !== conversationId) toast.error(message);
      }
    });

    return () => {
      streamController.setOnStreamFinished(null);
    };
  }, [chatDock, organizationSlug, queryClient]);

  useEffect(() => {
    if (!chatDock.hydrated || !organizationSlug) {
      return;
    }

    const staleIds = chatDock.tabs
      .filter((tab) => !tab.isPending && tab.streamSnapshot !== null)
      .map((tab) => tab.id);

    if (staleIds.length === 0) {
      return;
    }

    for (const conversationId of staleIds) {
      chatDock.clearStreamSnapshot(conversationId);
      void queryClient.invalidateQueries({ queryKey: messagesQueryKey(conversationId) });
    }

    void queryClient.invalidateQueries({ queryKey: conversationsQueryKey(organizationSlug) });
  }, [chatDock, chatDock.hydrated, organizationSlug, queryClient]);

  useEffect(() => {
    if (!chatDock.hydrated || !organizationSlug) {
      return;
    }

    if (!consumeNewRequestQueryParam()) {
      return;
    }

    chatDock.openNewTab();
  }, [chatDock, chatDock.hydrated, organizationSlug]);

  return null;
});

/** Expandable conversation panel above the footer status row. */
export const ChatDockPanelHost = observer(function ChatDockPanelHost({
  organizationSlug,
  currentUser,
}: {
  organizationSlug: string;
  currentUser: InboxCurrentUser;
}) {
  const { chatDock } = useAppShellStore();

  if (!organizationSlug || !chatDock.hasTabs || !chatDock.panelOpen || !chatDock.activeTab) {
    return null;
  }

  return (
    <ChatDockPanel organizationSlug={organizationSlug} currentUser={currentUser} store={chatDock} />
  );
});

/** Right-side footer controls: New chat icon, or open conversation tabs. */
export const ChatDockFooterControls = observer(function ChatDockFooterControls({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const intl = useIntl();
  const { chatDock } = useAppShellStore();

  if (!organizationSlug) {
    return null;
  }

  if (!chatDock.hasTabs) {
    return (
      <AiFeatureAction organizationSlug={organizationSlug} variant="ghost">
        <Button
          type="button"
          variant="secondary"
          size="compact"
          aria-label={intl.formatMessage(chatDockMessages.newChat)}
          onClick={() => chatDock.openNewTab()}
        >
          <ChatCircleIcon data-icon="inline-start" />
          <FooterLabel hideBelow="small">
            <FormattedMessage {...chatDockMessages.newChat} />
          </FooterLabel>
        </Button>
      </AiFeatureAction>
    );
  }

  return (
    <ChatDockTabBar
      tabs={chatDock.tabs}
      activeTabId={chatDock.activeTabId}
      organizationSlug={organizationSlug}
      onSelectTab={(tabId) => chatDock.selectTab(tabId)}
      onCloseTab={(tabId) => {
        chatDock.closeTab(tabId);
      }}
      onNewTab={() => chatDock.openNewTab()}
    />
  );
});
