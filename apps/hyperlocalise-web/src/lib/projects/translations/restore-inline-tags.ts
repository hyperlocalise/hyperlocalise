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

import { INLINE_TAG_PLACEHOLDER, inlineTagsMatch } from "./inline-tag-match";

type Tag = { token: string; markup: string };

/** A placeholder ends in its position and names a checksum of that position and its markup. */
function standsFor(token: string, markup: string) {
  const [, checksum, position] = /_([0-9A-F]+)_(\d+)\D$/.exec(token) ?? [];
  const digest = createHash("sha256").update(`${position}:${markup}`).digest("hex");
  return checksum !== undefined && digest.slice(0, checksum.length).toUpperCase() === checksum;
}

/** The markup of each placeholder of `tagged`, read from `text`, or null when the texts differ. */
function readTags(tagged: string, text: string): Tag[] | null {
  const pieces = tagged.split(INLINE_TAG_PLACEHOLDER);
  const tokens = tagged.match(INLINE_TAG_PLACEHOLDER) ?? [];
  if (!text.startsWith(pieces[0]!)) return null;
  let start = pieces[0]!.length;
  const tags: Tag[] = [];
  for (const [index, token] of tokens.entries()) {
    const next = pieces[index + 1]!;
    let end = start + 1;
    while (
      end <= text.length &&
      !(text.startsWith(next, end) && standsFor(token, text.slice(start, end)))
    ) {
      end += 1;
    }
    if (end > text.length) return null;
    tags.push({ token, markup: text.slice(start, end) });
    start = end + next.length;
  }
  return start === text.length ? tags : null;
}

/**
 * Tags with what tells them apart. The two halves of a link carry the markup of both, because one
 * half (`[` in Markdown, `]` in AsciiDoc) is the same for every link. Null when a half is missing.
 */
function identifyTags(tags: Tag[]): { token: string; identity: string }[] | null {
  const identities = tags.map(({ markup }) => markup);
  const open: number[] = [];
  for (const [index, { markup }] of tags.entries()) {
    if (markup.startsWith("]")) {
      const opener = open.pop();
      if (opener === undefined) return null;
      const link = JSON.stringify([tags[opener]!.markup, markup]);
      identities[opener] = `open ${link}`;
      identities[index] = `close ${link}`;
    } else if (markup.endsWith("[")) {
      open.push(index);
    }
  }
  if (open.length > 0) return null;
  return tags.map(({ token }, index) => ({ token, identity: identities[index]! }));
}

/** `text` with the placeholders of `source` for its markup, or null when they do not fit it. */
function restoreTags(source: string, tagged: string, text: string): string | null {
  const targetTags = readTags(tagged, text);
  if (!targetTags) return null;
  const sourceTokens = source.match(INLINE_TAG_PLACEHOLDER) ?? [];
  if (sourceTokens.length !== targetTags.length) return null;
  const sourceTags: Tag[] = [];
  for (const token of sourceTokens) {
    const tag = targetTags.find(({ markup }) => standsFor(token, markup));
    if (!tag) return null;
    sourceTags.push({ token, markup: tag.markup });
  }
  const left = identifyTags(sourceTags);
  const wanted = identifyTags(targetTags);
  if (!left || !wanted) return null;
  const tokens: string[] = [];
  for (const { identity } of wanted) {
    const index = left.findIndex((tag) => tag.identity === identity);
    if (index === -1) return null;
    tokens.push(left.splice(index, 1)[0]!.token);
  }
  return tagged.replace(INLINE_TAG_PLACEHOLDER, () => tokens.shift()!);
}

/**
 * `hl entries --source` lines a Markdown or AsciiDoc output up with its source, but writes links
 * and other inline markup out as text, while the source's strings hold placeholders for it.
 * `tagged` is the same file read on its own, with placeholders numbered in its own order. A string
 * gets the source's placeholders, also around links that changed places, when both reads hold the
 * same translation and it has exactly the source's markup. Any other string keeps its text.
 */
export function restoreInlineTagPlaceholders(input: {
  sourceEntries: Record<string, string>;
  aligned: Record<string, string>;
  tagged: Record<string, string>;
}): Record<string, string> {
  return Object.fromEntries(
    Object.entries(input.aligned).map(([key, text]) => {
      const source = input.sourceEntries[key] ?? "";
      const tagged = input.tagged[key];
      if (tagged === undefined || inlineTagsMatch(source, text)) return [key, text];
      return [key, restoreTags(source, tagged, text) ?? text];
    }),
  );
}
