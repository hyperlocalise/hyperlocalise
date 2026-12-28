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
import { makeAutoObservable, observableRef } from "mobx";
import type { UIMessage } from "ai";

import {
  SUGGEST_PICTURE_WORDS_TOOL_NAME,
  suggestedPictureWords,
} from "@/lib/agent-contracts/picture-words";

/** One text of the picture, as it was when the person asked. */
export type ChatPictureWord = {
  id: string;
  number: number;
  source: string;
  translation: string;
  isPicked?: boolean;
};

/** The image or video open in the content editor, in one language. */
export type ChatPicture = {
  segmentId: string;
  targetLocale: string;
  kind: "image" | "video";
  words: ChatPictureWord[];
};

/** One picture in one language. */
export function chatPictureId(picture: Pick<ChatPicture, "segmentId" | "targetLocale">) {
  return `${picture.segmentId}:${picture.targetLocale}`;
}

export type ChatPictureSuggestion = {
  id: string;
  words: { id: string; before: string; after: string }[];
};

export type ChatPictureReply = {
  conversationId: string;
  status: "streaming" | "complete" | "error";
  aiCreditExhausted: boolean;
  text: string;
};

type Snapshot = {
  conversationId: string;
  responseToMessageId: string;
  message: UIMessage;
  status: "streaming" | "complete" | "error";
  aiCreditExhausted?: boolean;
};

/**
 * What the agent said about the pictures people asked it about, and the words it offers. A reply's
 * snapshot is gone once it is saved, so it is kept here until the editor has taken it in.
 */
export class PictureChatStore {
  /** The picture on the page now. */
  open: ChatPicture | null = null;
  repliesByPictureId: Record<string, ChatPictureReply> = {};
  suggestionsByPictureId: Record<string, ChatPictureSuggestion[]> = {};
  private readonly askedByMessageId = new Map<string, ChatPicture>();
  private readonly seenCallIds = new Set<string>();

  constructor() {
    makeAutoObservable<this, "askedByMessageId" | "seenCallIds">(
      this,
      {
        open: observableRef,
        repliesByPictureId: observableRef,
        suggestionsByPictureId: observableRef,
        askedByMessageId: false,
        seenCallIds: false,
      },
      { autoBind: true },
    );
  }

  setOpen(picture: ChatPicture | null) {
    this.open = picture;
  }

  rememberAsked(messageId: string, picture: ChatPicture | undefined) {
    if (picture) this.askedByMessageId.set(messageId, picture);
  }

  /** Reads a reply as it comes in. A reply to anything but a picture is left alone. */
  readReply(snapshot: Snapshot) {
    const asked = this.askedByMessageId.get(snapshot.responseToMessageId);
    if (!asked) return;
    const pictureId = chatPictureId(asked);
    this.repliesByPictureId = {
      ...this.repliesByPictureId,
      [pictureId]: {
        conversationId: snapshot.conversationId,
        status: snapshot.status,
        aiCreditExhausted: snapshot.aiCreditExhausted ?? false,
        text: snapshot.message.parts
          .flatMap((part) => (part.type === "text" ? [part.text] : []))
          .join("\n\n")
          .trim(),
      },
    };
    const found = snapshot.message.parts.flatMap((part): ChatPictureSuggestion[] => {
      if (!isSuggestion(part) || this.seenCallIds.has(part.toolCallId)) return [];
      this.seenCallIds.add(part.toolCallId);
      const words = suggestedPictureWords(part.input).flatMap(({ number, text }) => {
        const word = asked.words.find((each) => each.number === number);
        return word && word.translation !== text
          ? [{ id: word.id, before: word.translation, after: text }]
          : [];
      });
      return words.length ? [{ id: part.toolCallId, words }] : [];
    });
    if (found.length) {
      this.suggestionsByPictureId = {
        ...this.suggestionsByPictureId,
        [pictureId]: [...(this.suggestionsByPictureId[pictureId] ?? []), ...found],
      };
    }
  }

  /** The editor shows it from here on. */
  takeSuggestion(pictureId: string, suggestionId: string) {
    this.suggestionsByPictureId = {
      ...this.suggestionsByPictureId,
      [pictureId]: (this.suggestionsByPictureId[pictureId] ?? []).filter(
        ({ id }) => id !== suggestionId,
      ),
    };
  }
}

type SuggestionPart = { toolCallId: string; input?: unknown };

/** A call that has gone through. Its words are whole only then. */
function isSuggestion(part: UIMessage["parts"][number]): part is typeof part & SuggestionPart {
  const isCall =
    part.type === `tool-${SUGGEST_PICTURE_WORDS_TOOL_NAME}` ||
    (part.type === "dynamic-tool" && part.toolName === SUGGEST_PICTURE_WORDS_TOOL_NAME);
  return isCall && "state" in part && part.state === "output-available";
}
