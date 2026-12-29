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
import { describe, expect, it } from "vite-plus/test";

import { appendChatPageContext, chatPageContextSchema } from "./chat-page-context";
import { suggestedPictureWords } from "./picture-words";

describe("picture words", () => {
  it("adds the numbered texts of the open image to the message", () => {
    const context = chatPageContextSchema.parse({
      kind: "content-editor-segment",
      sourceText: "poster.png",
      picture: {
        id: "seg-1:de",
        kind: "image",
        words: [
          { id: "a", number: 1, source: "Start now", translation: "Jetzt starten", isPicked: true },
          { id: "b", number: 2, source: 'Say "hi"', translation: "" },
        ],
      },
    });
    expect(appendChatPageContext("Make it shorter", context)).toContain(
      [
        "- It is an image with these numbered texts:",
        '  - Text 1 (picked): "Start now", translated as "Jetzt starten"',
        '  - Text 2: "Say \\"hi\\"", translated as nothing yet',
      ].join("\n"),
    );
  });

  it("reads only whole suggestions, also while the call still streams in", () => {
    expect(suggestedPictureWords({ words: [{ number: 1, text: " Los " }] })).toEqual([
      { number: 1, text: "Los" },
    ]);
    expect(suggestedPictureWords({ words: [{ number: 1 }] })).toEqual([]);
    expect(suggestedPictureWords(undefined)).toEqual([]);
  });
});
