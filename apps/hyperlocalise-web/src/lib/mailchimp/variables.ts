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

/** Finds a merge tag in a string. Imported files have it as a custom placeholder. */
export const MAILCHIMP_MERGE_TAG_PATTERN = String.raw`\*\|[^|]+\|\*`;

const MERGE_TAG = new RegExp(MAILCHIMP_MERGE_TAG_PATTERN, "g");
/** Tags that can be inside a sentence. */
const INLINE_NAMES = "(?:a|abbr|b|big|br|code|em|font|i|mark|s|small|span|strong|sub|sup|u)\\b";
/** Tags that start or end a sentence. An image has a text of its own. */
const BLOCK_TAG = String.raw`<\/?(?!${INLINE_NAMES}|img\b)[a-z][^>]*>`;
/** Everything between two block tags that has no words. Comments are matched to pass over them. */
const WORDLESS = new RegExp(
  String.raw`<!--[\s\S]*?-->|(?<=${BLOCK_TAG}|-->)(?:\s|<\/?${INLINE_NAMES}[^>]*>|${MAILCHIMP_MERGE_TAG_PATTERN})+(?=${BLOCK_TAG}|<!--)`,
  "gi",
);
/** The page title of Mailchimp's own designs is the subject's merge tag. */
const TITLE = new RegExp(
  String.raw`<title\b[^>]*>\s*${MAILCHIMP_MERGE_TAG_PATTERN}\s*<\/title>`,
  "gi",
);
const MAILCHIMP_MERGE_PLACEHOLDER = /<!--HL_MC_VAR_(\d+)-->/g;

/**
 * Takes out the merge tags that stand on their own, such as `<p>*|LIST:ADDRESS|*</p>`: there is
 * nothing to translate. One inside a sentence stays, so people and AI can place it.
 */
export function protectMailchimpMergeTags(value: string): { text: string; tokens: string[] } {
  const tokens: string[] = [];
  const takeOut = (match: string) => {
    tokens.push(match);
    return `<!--HL_MC_VAR_${tokens.length - 1}-->`;
  };
  const text = value
    .replace(TITLE, takeOut)
    .replace(WORDLESS, (match) =>
      match.startsWith("<!--") ? match : match.replace(MERGE_TAG, takeOut),
    );
  return { text, tokens };
}

/** Files imported by earlier versions also have placeholders inside sentences. */
export function restoreMailchimpMergeTags(text: string, tokens: string[]): string {
  return text.replace(MAILCHIMP_MERGE_PLACEHOLDER, (match, index) => {
    const token = tokens[Number(index)];
    return token !== undefined ? token : match;
  });
}
