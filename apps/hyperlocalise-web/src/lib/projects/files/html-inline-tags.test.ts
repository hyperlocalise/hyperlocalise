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

import { extractHtmlIngestEntries } from "./html-ingest-entries";
import { htmlInlineTagsForTexts } from "./html-inline-tags";

const HTML = `<html><body><p>Read the <a href="/terms?x=1&amp;y=2">terms</a> and <b>agree</b>.</p><p>No tags here.</p></body></html>`;

describe("htmlInlineTagsForTexts", () => {
  it("finds the tag behind each placeholder that ingest wrote", () => {
    const entries = extractHtmlIngestEntries(HTML, { sentences: true });
    const texts = new Map(Object.entries(entries));
    const tags = htmlInlineTagsForTexts(HTML, texts);

    const [key, text] = Object.entries(entries).find(([, value]) => value.includes("\x1e"))!;
    const names = Array.from(text.matchAll(/\x1e(HLHTPH_[0-9A-F]{12}_\d+)\x1f/g), (m) => m[1]!);
    expect(names).toHaveLength(4);
    expect(names.map((name) => tags.get(key)?.[name])).toEqual([
      '<a href="/terms?x=1&amp;y=2">',
      "</a>",
      "<b>",
      "</b>",
    ]);
    // Texts without placeholders get no map.
    expect(tags.size).toBe(1);
  });

  it("leaves out placeholders no tag in the document matches", () => {
    const tags = htmlInlineTagsForTexts(
      "<p>Other <i>page</i></p>",
      new Map([["k", "a\x1eHLHTPH_000000000000_0\x1fb"]]),
    );
    expect(tags.size).toBe(0);
  });
});
