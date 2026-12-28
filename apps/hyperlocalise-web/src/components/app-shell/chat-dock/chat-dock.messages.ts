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
import { defineMessages } from "react-intl";

export const chatDockMessages = defineMessages({
  newChat: {
    id: "mV0v+ofKFK",
    defaultMessage: "New request",
    description: "Button to open a new chat dock tab",
  },
  closeTab: {
    id: "1fxDZQx14T",
    defaultMessage: "Close chat",
    description: "Accessible label for closing a chat dock tab",
  },
  collapsePanel: {
    id: "yZhpu31YiJ",
    defaultMessage: "Collapse chat",
    description: "Accessible label for collapsing the chat dock panel",
  },
  tabListAriaLabel: {
    defaultMessage: "Chat conversations",
    id: "vuJalRUhn9",
    description: "Accessible label for the chat dock tab list",
  },

  expandPanel: {
    id: "GmObeT3Tn1",
    defaultMessage: "Expand chat",
    description: "Accessible label for expanding the chat dock panel",
  },
  openInInbox: {
    id: "vVbXCgpKIh",
    defaultMessage: "Open in Inbox",
    description: "Link from chat dock to the full inbox page",
  },
  emptyComposer: {
    id: "NuylnhUe8K",
    defaultMessage: "Ask Hyperlocalise…",
    description: "Placeholder for a new chat dock composer",
  },
  emptyTitle: {
    id: "wUNlUdJpD/",
    defaultMessage: "Welcome to Hyperlocalise",
    description: "Empty state title for a new chat dock conversation",
  },
  emptySubtitle: {
    id: "v3BuukETY6",
    defaultMessage: "Ask about strings, localize images or short videos, or anything else",
    description: "Empty state subtitle describing chat capabilities",
  },
  suggestionFindContext: {
    id: "pehDkakH9A",
    defaultMessage: "What's the context of a string",
    description: "Suggested prompt chip to find localisation context",
  },
  suggestionLocalizeImage: {
    defaultMessage: "Localize an image",
    id: "6ofd3aj3i1",
    description: "Suggested prompt chip to localize an attached image via a file translation job",
  },
  suggestionLocalizeVideo: {
    defaultMessage: "Localize a short video",
    id: "Thq8Nht0hH",
    description:
      "Suggested prompt chip to localize an attached short video via a file translation job",
  },
  suggestionSegmentContext: {
    id: "01h5d0m29X",
    defaultMessage: "Context of {source}",
    description: "Suggested prompt chip for the currently selected CAT segment source string",
  },
  promptFindContext: {
    id: "FLl4UNTozx",
    defaultMessage: "What's the context of",
    description:
      "Prefilled prompt stem when choosing the find-context chip without a selected string",
  },
  promptLocalizeImage: {
    defaultMessage: "Localize the attached image to",
    id: "9xLYM1kt9j",
    description:
      "Prefilled prompt stem when choosing the localize-image chip; trailing space lets the user add a target language",
  },
  promptLocalizeVideo: {
    defaultMessage: "Localize the attached video to",
    id: "0w8pdWYmk/",
    description:
      "Prefilled prompt stem when choosing the localize-video chip; trailing space lets the user add a target language",
  },
  promptSegmentContext: {
    id: "ERiH8D9Q+l",
    defaultMessage: 'What\'s the context of "{source}"?',
    description:
      "Prefilled prompt when asking for context of the selected CAT segment source string",
  },
  streaming: {
    id: "pXpP8bdMfG",
    defaultMessage: "Generating response",
    description: "Accessible label for a streaming chat tab indicator",
  },
  maxStreams: {
    id: "tTe42MEa85",
    defaultMessage:
      "Couldn't start the reply. You can run up to {count, plural, one {# chat} other {# chats}} at once.",
    description: "Toast when the concurrent stream limit is reached",
  },
  createFailed: {
    id: "tDYfkIDhCw",
    defaultMessage: "Couldn't start this chat. Try again.",
    description: "Error when creating a conversation from the chat dock fails",
  },
  sendFailed: {
    id: "0M/H5Y7300",
    defaultMessage: "Couldn't send your message. Try again.",
    description: "Error when sending a chat dock reply fails",
  },
  conversationMissing: {
    id: "d8Vs3k3UER",
    defaultMessage: "This conversation is no longer available.",
    description: "Toast when a docked conversation returns 404",
  },
  panelErrorTitle: {
    id: "JUuGM9l9Sp",
    defaultMessage: "Couldn't show the chat",
    description: "Title shown when the chat dock panel fails to render",
  },
  panelErrorDescription: {
    id: "K99IJACIpb",
    defaultMessage: "The rest of your workspace is still available. Try loading this chat again.",
    description: "Description shown when the chat dock panel fails to render",
  },
  tryAgain: {
    id: "hjMbjSqPe8",
    defaultMessage: "Try again",
    description: "Button to retry rendering the chat dock panel",
  },
  closeChat: {
    id: "wANdpDUOzB",
    defaultMessage: "Close chat",
    description: "Button to collapse a failed chat dock panel",
  },
  stopFailed: {
    id: "klecEyfYQE",
    defaultMessage: "Couldn't stop the reply. Try again.",
    description: "Error when asking the agent to stop its current reply fails",
  },
  queuedSendFailed: {
    id: "CehX75+jj7",
    defaultMessage: "Couldn't send your queued message. It is still in the queue.",
    description: "Error when sending a message that was queued while the agent answered fails",
  },
  replyFailed: {
    defaultMessage: "Couldn't finish the reply. Send your message again.",
    id: "ZW4Mh9gFzu",
    description: "Above the chat's message box, when the agent's reply stopped with an error",
  },
});
