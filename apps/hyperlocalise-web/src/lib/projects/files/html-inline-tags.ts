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
import { createHash } from "node:crypto";

import { HTML_TAG_PATTERN } from "./html-ingest-entries";

// oxlint-disable-next-line no-control-regex
const HTML_PLACEHOLDER = /\x1e(HLHTPH_([0-9A-F]{12})_(\d+))\x1f/g;

/** Placeholder name (the marker without its delimiters) → the tag it stands for. */
export type InlineTagMap = Record<string, string>;

/**
 * Finds the HTML tag behind each inline-tag placeholder in `texts`. A placeholder's hex is the
 * start of `sha256("<n>:<tag>")`, so each of the document's tags is tried until one hashes to it.
 * This holds whatever key layout or segmentation produced the text. A placeholder that no tag in
 * `html` matches is left out. Returns, for each text that has placeholders, its map.
 */
export function htmlInlineTagsForTexts(
  html: string,
  texts: ReadonlyMap<string, string>,
): Map<string, InlineTagMap> {
  const result = new Map<string, InlineTagMap>();
  let literals: string[] | null = null;
  // Placeholder index → hex → tag, filled on first use of each index.
  const byIndex = new Map<number, Map<string, string>>();

  const tagFor = (hex: string, index: number): string | undefined => {
    let hashes = byIndex.get(index);
    if (!hashes) {
      literals ??= [...new Set(Array.from(html.matchAll(HTML_TAG_PATTERN), (match) => match[0]))];
      hashes = new Map();
      for (const literal of literals) {
        const digest = createHash("sha256").update(`${index}:${literal}`).digest("hex");
        const key = digest.slice(0, 12).toUpperCase();
        if (!hashes.has(key)) {
          hashes.set(key, literal);
        }
      }
      byIndex.set(index, hashes);
    }
    return hashes.get(hex);
  };

  for (const [id, text] of texts) {
    if (!text.includes("\x1eHLHTPH_")) {
      continue;
    }
    const tags: InlineTagMap = {};
    let found = false;
    for (const match of text.matchAll(HTML_PLACEHOLDER)) {
      const [, name, hex, index] = match;
      const tag = tagFor(hex!, Number.parseInt(index!, 10));
      if (tag !== undefined) {
        tags[name!] = tag;
        found = true;
      }
    }
    if (found) {
      result.set(id, tags);
    }
  }
  return result;
}
