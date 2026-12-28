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
import type { UIMessage } from "ai";
import { describe, expect, it } from "vite-plus/test";

import { ChatDockStore } from "./chat-dock-store";
import type { ChatPicture } from "./picture-chat-store";

const picture: ChatPicture = {
  segmentId: "seg-1",
  targetLocale: "de",
  kind: "image",
  words: [
    { id: "headline", number: 1, source: "Fresh bread", translation: "Frisch gebackenes Brot" },
    { id: "button", number: 2, source: "Start now", translation: "Jetzt starten" },
  ],
};

function reply(parts: unknown[], status: "streaming" | "complete" = "complete") {
  return {
    conversationId: "conv-1",
    responseToMessageId: "msg-1",
    message: { id: "stream-1", role: "assistant", parts: parts as UIMessage["parts"] } as const,
    status,
  };
}

const call = (state: string, words: unknown) => ({
  type: "tool-suggest_picture_words",
  toolCallId: "call-1",
  state,
  input: { words },
});

describe("PictureChatStore", () => {
  it("keeps the words of a finished call, against the text the person asked about", () => {
    const store = new ChatDockStore();
    store.pictures.rememberAsked("msg-1", picture);
    store.setStreamSnapshot(
      "conv-1",
      reply([call("input-streaming", [{ number: 1, text: "Ofen" }])], "streaming"),
    );
    expect(store.pictures.suggestionsByPictureId["seg-1:de"]).toBeUndefined();

    const done = reply([
      call("output-available", [
        { number: 1, text: "Ofenfrisch" },
        { number: 2, text: "Jetzt starten" },
        { number: 9, text: "Nowhere" },
      ]),
      { type: "text", text: "I made the headline shorter." },
    ]);
    store.setStreamSnapshot("conv-1", done);
    // Read again on every piece of the reply, and still there once the reply is saved.
    store.setStreamSnapshot("conv-1", done);
    store.clearStreamSnapshot("conv-1");

    expect(store.pictures.suggestionsByPictureId["seg-1:de"]).toEqual([
      {
        id: "call-1",
        words: [{ id: "headline", before: "Frisch gebackenes Brot", after: "Ofenfrisch" }],
      },
    ]);
    expect(store.pictures.repliesByPictureId["seg-1:de"]).toMatchObject({
      status: "complete",
      text: "I made the headline shorter.",
    });
    store.pictures.takeSuggestion("seg-1:de", "call-1");
    expect(store.pictures.suggestionsByPictureId["seg-1:de"]).toEqual([]);
  });

  it("leaves other replies alone", () => {
    const store = new ChatDockStore();
    store.setStreamSnapshot("conv-1", reply([{ type: "text", text: "Hello" }]));
    expect(store.pictures.repliesByPictureId).toEqual({});
  });

  it("sends the picture along only with the string it belongs to", () => {
    const store = new ChatDockStore();
    const page = { kind: "content-editor-segment", key: "k", sourceText: "s" } as const;
    store.pictures.setOpen(picture);
    store.setPageContext({ ...page, segmentId: "seg-1", targetLocale: "de" });
    expect(store.messageContext?.picture).toEqual(picture);
    store.setPageContext({ ...page, segmentId: "seg-2", targetLocale: "de" });
    expect(store.messageContext?.picture).toBeUndefined();
  });
});
