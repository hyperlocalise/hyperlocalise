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
import { createInboxApi } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-api";
import { apiClient } from "@/lib/api-client-instance";

import { getChatStreamController } from "./chat-stream-controllers";
import type { ChatDockPageContext, ChatDockStore } from "./store/chat-dock-store";

/** Sends messages for what is not a chat itself: the queue, and places in the app that ask. */
export const chatMessageApi = createInboxApi(apiClient);

/**
 * Asks the agent from outside the chat, in the given conversation or in a new one. It ends when the
 * message is saved; the reply arrives in the store, and `reply` ends with it.
 */
export async function askInChat(
  store: ChatDockStore,
  message: { conversationId?: string; text: string; pageContext: ChatDockPageContext | null },
) {
  const { conversationId, text, pageContext } = message;
  const { organizationSlug } = store;
  const streamController = getChatStreamController(organizationSlug, store);
  // The agent is still answering something else in this chat: it takes this one next.
  if (conversationId && streamController.isStreaming(conversationId)) {
    store.enqueueMessage(conversationId, { text, files: [], pageContext });
    return { conversationId, reply: null };
  }
  const sent = conversationId
    ? {
        conversationId,
        message: await chatMessageApi.sendMessage(organizationSlug, conversationId, {
          text,
          files: [],
        }),
      }
    : await chatMessageApi
        .createConversation(organizationSlug, {
          text,
          files: [],
          projectId: pageContext?.projectId,
        })
        .then((created) => ({
          conversationId: created.conversation.id,
          message: created.message,
        }));
  if (!sent.message) throw new Error("The server did not return the message");
  streamController.rememberPageContext(sent.message.id, pageContext);
  const reply = streamController.start({
    conversationId: sent.conversationId,
    responseToMessageId: sent.message.id,
    text,
  });
  return { conversationId: sent.conversationId, reply };
}
