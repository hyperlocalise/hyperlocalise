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
/**
 * Prepares what the repository agent found for a query comment. The text comes from a model that
 * has read code and customer text, and everyone who can open the query reads it, so the comment
 * keeps file names but drops quoted code, images, links and mentions.
 */

const FENCED_CODE = /^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[^\n]*(?=\n|$)|$)/gm;
const IMAGE = /!\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g;
const LINK = /\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g;
const AUTO_LINK = /<(?:https?|mailto|mention):[^>\s]*>/gi;
const LINK_DEFINITION = /^[ \t]*\[[^\]\n]+\]:[ \t]*\S.*$/gm;
const RAW_HTML = /<[/!?]?[a-z][^<>]*>/gi;
/** What could still open a tag. */
const TAG_START = /<(?=[a-z/!?])/gi;
const INLINE_CODE = /(`+)([^`\n]+?)\1/g;

/** A file path with an optional line or line range, such as `src/cart/basket.tsx:12-18`. */
const FILE_REFERENCE = /^[\w@.()[\]/ -]+\.\w{1,10}(?::\d+(?:-\d+)?)?$/;
/** A key, a component name or an ICU placeholder: a single word with no code around it. */
const SINGLE_NAME = /^\{?[\w.$:/-]+\}?$/;

function plainInlineCode(code: string, sourceText: string | null): string | null {
  const text = code.trim();
  if (FILE_REFERENCE.test(text) || SINGLE_NAME.test(text)) {
    return text;
  }
  // The string itself is on the query already.
  if (sourceText?.includes(text)) {
    return text;
  }
  return /[A-Za-z_$][\w$]*/.exec(text)?.[0] ?? null;
}

/** Removing one link or tag can join the halves of another, so it goes on until nothing is left. */
function withoutLinksAndTags(text: string): string {
  let before: string;
  let after = text;
  do {
    before = after;
    after = before
      .replace(LINK_DEFINITION, "")
      .replace(IMAGE, "$1")
      .replace(LINK, "$1")
      .replace(AUTO_LINK, "")
      .replace(RAW_HTML, "");
  } while (after !== before);
  return after.replace(TAG_START, "");
}

export function formatAgentReplyBody(summary: string, sourceText: string | null): string {
  const spans: string[] = [];
  const withoutCode = summary
    .replace(FENCED_CODE, "")
    .replace(INLINE_CODE, (_match, _ticks, code) => {
      const text = plainInlineCode(code as string, sourceText);
      if (text === null) {
        return "";
      }
      // Set aside, so the rules below do not touch placeholders or tags in the string itself.
      spans.push(text);
      return `\uE000${spans.length - 1}\uE000`;
    });
  return withoutLinksAndTags(withoutCode)
    .replace(/\uE000(\d+)\uE000/g, (_match, index) => `\`${spans[Number(index)] ?? ""}\``)
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
