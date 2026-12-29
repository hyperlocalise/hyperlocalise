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

import { openChanges, takeSuggestions, type PictureText } from "./word-changes";

const texts = (...translations: string[]): PictureText[] =>
  translations.map((translation, index) => ({
    id: String(index + 1),
    number: index + 1,
    source: "",
    translation,
  }));
const suggest = (id: string, before: string, after: string) => ({
  id: `call-${after}`,
  words: [{ id, before, after }],
});

describe("words from the agent", () => {
  it("go in at once when nobody touched the text", () => {
    const { changes, words } = takeSuggestions([], [suggest("1", "Brot", "Ofen")], texts("Brot"));
    expect(words).toEqual([{ id: "1", text: "Ofen" }]);
    expect(openChanges(changes, texts("Ofen"))).toEqual([
      { id: "1", before: "Brot", after: "Ofen", isOffered: false },
    ]);
  });

  it("are only offered for a text the person changed meanwhile", () => {
    const { changes, words } = takeSuggestions([], [suggest("1", "Brot", "Ofen")], texts("Laib"));
    expect(words).toEqual([]);
    expect(openChanges(changes, texts("Laibe"))).toEqual([
      { id: "1", before: "Laibe", after: "Ofen", isOffered: true },
    ]);
  });

  it("undo to the person's own words after a second try", () => {
    const first = takeSuggestions([], [suggest("1", "Brot", "Ofen")], texts("Brot"));
    const second = takeSuggestions(first.changes, [suggest("1", "Ofen", "Laib")], texts("Ofen"));
    expect(second.changes).toEqual([{ id: "1", before: "Brot", after: "Laib", isOffered: false }]);
  });

  it("give the same when they are taken in twice", () => {
    const suggestions = [suggest("1", "Brot", "Ofen"), suggest("1", "Ofen", "Laib")];
    const once = takeSuggestions([], suggestions, texts("Brot"));
    expect(takeSuggestions([], suggestions, texts("Brot"))).toEqual(once);
    expect(once.words).toEqual([{ id: "1", text: "Laib" }]);
  });

  it("are the person's once they type in them, and gone with their text", () => {
    const { changes } = takeSuggestions([], [suggest("1", "Brot", "Ofen")], texts("Brot"));
    expect(openChanges(changes, texts("Ofen!"))).toEqual([]);
    expect(openChanges(changes, [])).toEqual([]);
  });
});
