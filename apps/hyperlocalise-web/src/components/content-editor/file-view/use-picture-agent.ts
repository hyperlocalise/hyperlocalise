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
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useIntl } from "react-intl";

import { askInChat } from "@/components/app-shell/chat-dock/ask-in-chat";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { CHAT_DOCK_MAX_CONCURRENT_STREAMS } from "@/components/app-shell/chat-dock/store/chat-dock-persistence";
import type { ChatDockStore } from "@/components/app-shell/chat-dock/store/chat-dock-store";
import { chatPictureId } from "@/components/app-shell/chat-dock/store/picture-chat-store";
import { useOptionalAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import type { PictureAgent } from "@/packages/content-editor/asking-the-agent/word-changes";

/** Nothing to take in. One array, so that it is the same on every render. */
const NO_SUGGESTIONS: PictureAgent["suggestions"] = [];

/**
 * The web chat's agent for the words of the open image or video, or nothing where there is no chat
 * or AI is off. The conversation is the same one that the chat at the bottom of the page shows.
 * Call it in an observer.
 */
export function usePictureAgent(picture: {
  kind: "image" | "video";
  segmentId: string;
  targetLocale: string;
  /** Whether AI may be used for this project's words. */
  isAllowed: boolean;
}): PictureAgent | undefined {
  const { kind, segmentId, targetLocale, isAllowed } = picture;
  const intl = useIntl();
  const queryClient = useQueryClient();
  const chatDock = useOptionalAppShellStore()?.chatDock;
  const page = chatDock?.pageContext?.segmentId === segmentId ? chatDock.pageContext : null;
  const organizationSlug = chatDock?.organizationSlug ?? "";
  const [sendProblem, setSendProblem] = useState<string | null>(null);

  useEffect(() => () => chatDock?.pictures.setOpen(null), [chatDock]);

  if (!chatDock || !organizationSlug || !page || !isAllowed) return undefined;

  const id = chatPictureId(picture);
  const reply = chatDock.pictures.repliesByPictureId[id];
  const conversationId = reply?.conversationId;

  async function ask(store: ChatDockStore, text: string) {
    // Read now: the person may open another picture before the message is saved.
    const { conversationId: askedIn, reply: started } = await askInChat(store, {
      conversationId,
      text,
      pageContext: store.messageContext,
    });
    void started?.then((result) => {
      if (result.started || result.reason !== "max_streams") return;
      setSendProblem(
        intl.formatMessage(chatDockMessages.maxStreams, {
          count: CHAT_DOCK_MAX_CONCURRENT_STREAMS,
        }),
      );
    });
    void queryClient.invalidateQueries({ queryKey: ["conversations", organizationSlug] });
    void queryClient.invalidateQueries({ queryKey: ["conversation-messages", askedIn] });
  }

  return {
    isWorking: reply?.status === "streaming",
    answer: reply?.text ?? "",
    problem:
      sendProblem ??
      (reply?.aiCreditExhausted
        ? intl.formatMessage(aiCreditExhaustedMessages.exhausted)
        : reply?.status === "error"
          ? intl.formatMessage(chatDockMessages.replyFailed)
          : null),
    suggestions: chatDock.pictures.suggestionsByPictureId[id] ?? NO_SUGGESTIONS,
    onTaken: (suggestionId) => chatDock.pictures.takeSuggestion(id, suggestionId),
    onTextsChange: (words) => chatDock.pictures.setOpen({ kind, segmentId, targetLocale, words }),
    onAsk: async (text) => {
      setSendProblem(null);
      try {
        await ask(chatDock, text);
        return true;
      } catch (error) {
        console.error(error);
        setSendProblem(intl.formatMessage(chatDockMessages.sendFailed));
        return false;
      }
    },
    onOpenChat: conversationId
      ? () => chatDock.openTab({ id: conversationId, title: page.key })
      : undefined,
  };
}
