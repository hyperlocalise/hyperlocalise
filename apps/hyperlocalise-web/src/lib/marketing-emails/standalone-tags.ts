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

/** Tags that can be inside a sentence. */
const INLINE_NAMES = "(?:a|abbr|b|big|br|code|em|font|i|mark|s|small|span|strong|sub|sup|u)\\b";
/** Tags that start or end a sentence. An image has a text of its own. */
const BLOCK_TAG = String.raw`<\/?(?!${INLINE_NAMES}|img\b)[a-z][^>]*>`;

/**
 * Takes the personalization tags out of an email that stand on their own, such as
 * `<p>*|LIST:ADDRESS|*</p>`: there is nothing to translate. One inside a sentence stays, so people
 * and AI can place it.
 *
 * `pattern` finds one tag. `marker` names the comments that take its place.
 */
export function createStandaloneTagProtector(input: { pattern: string; marker: string }) {
  const tag = new RegExp(input.pattern, "g");
  // Everything between two block tags that has no words. Comments are matched to pass over them.
  const wordless = new RegExp(
    String.raw`<!--[\s\S]*?-->|(?<=^|${BLOCK_TAG}|-->)(?:\s|<\/?${INLINE_NAMES}[^>]*>|${input.pattern})+(?=$|${BLOCK_TAG}|<!--)`,
    "gi",
  );
  // The page title of a design is often the tag of the subject.
  const title = new RegExp(String.raw`<title\b[^>]*>\s*(?:${input.pattern})\s*<\/title>`, "gi");
  const comment = new RegExp(`<!--${input.marker}_(\\d+)-->`, "g");

  const protect = (value: string): { text: string; tokens: string[] } => {
    const tokens: string[] = [];
    const takeOut = (match: string) => {
      tokens.push(match);
      return `<!--${input.marker}_${tokens.length - 1}-->`;
    };
    const text = value
      .replace(title, takeOut)
      .replace(wordless, (match) =>
        match.startsWith("<!--") ? match : match.replace(tag, takeOut),
      );
    return { text, tokens };
  };

  /** Files imported by earlier versions also have comments inside sentences. */
  const restore = (text: string, tokens: readonly string[]): string =>
    text.replace(comment, (match, index) => tokens[Number(index)] ?? match);

  return { protect, restore };
}
