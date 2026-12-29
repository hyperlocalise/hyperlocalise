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
import { messageFormatParsesIcu, normalizeMessageFormat } from "@/lib/i18n/message-format";

import { countRunes } from "@/lib/qa/count-runes";

/*
 * How long a translation is against its character limit. The same rule runs in Go
 * (internal/i18n/segmentvalidate/length.go), so the field, the row and QA always agree.
 */

const BRANCH_START = /\{\s*[^\s{},]+\s*,\s*(?:plural|select|selectordinal)\s*,/;
const BRANCH_HEADER = new RegExp(BRANCH_START.source, "y");
const BRANCH_OFFSET = /\s*offset\s*:\s*-?\d+/y;
const BRANCH_SELECTOR = /\s*[^\s{}]+\s*\{/y;
const BRANCH_END = /\s*\}/y;

function matchAt(pattern: RegExp, text: string, at: number) {
  pattern.lastIndex = at;
  return pattern.exec(text)?.[0].length ?? 0;
}

/** The characters of `text` from `start`, with only the longest text of each plural or select. */
function measure(text: string, start: number, nested: boolean): { length: number; end: number } {
  let length = 0;
  let depth = 0;
  let at = start;
  while (at < text.length) {
    const character = String.fromCodePoint(text.codePointAt(at)!);
    if (character === "'" && /[{}'<>|#]/.test(text[at + 1] ?? "")) {
      const end = quoteEnd(text, at);
      length += countRunes(text.slice(at, end));
      at = end;
      continue;
    }
    if (character === "{") {
      const header = matchAt(BRANCH_HEADER, text, at);
      if (header > 0) {
        const branch = measureBranches(text, at + header);
        length += branch.length;
        at = branch.end;
        continue;
      }
      depth += 1;
    } else if (character === "}") {
      if (depth === 0 && nested) {
        return { length, end: at + 1 };
      }
      depth = Math.max(0, depth - 1);
    }
    length += 1;
    at += character.length;
  }
  if (nested) {
    throw new SyntaxError("a text is not closed");
  }
  return { length, end: at };
}

/** Where a quoted part ends. Quotes write braces as text, and `''` is one quote mark. */
function quoteEnd(text: string, start: number) {
  if (text[start + 1] === "'") {
    return start + 2;
  }
  let at = start + 1;
  while (at < text.length) {
    if (text[at] === "'") {
      if (text[at + 1] !== "'") {
        return at + 1;
      }
      at += 1;
    }
    at += 1;
  }
  return at;
}

function measureBranches(text: string, start: number): { length: number; end: number } {
  let longest = 0;
  let at = start + matchAt(BRANCH_OFFSET, text, start);
  for (;;) {
    const end = matchAt(BRANCH_END, text, at);
    if (end > 0) {
      return { length: longest, end: at + end };
    }
    const selector = matchAt(BRANCH_SELECTOR, text, at);
    if (selector === 0) {
      throw new SyntaxError("a plural or select is not closed");
    }
    const branch = measure(text, at + selector, true);
    longest = Math.max(longest, branch.length);
    at = branch.end;
  }
}

/**
 * The characters a limit counts: Unicode code points, so an emoji is one. A person only ever sees
 * one form of a plural or select, so its longest form counts and its ICU code doesn't. `#` and
 * placeholders count as they are written. A message with broken syntax counts whole.
 */
export function translationLength(text: string, messageFormat?: string | null) {
  if (!BRANCH_START.test(text) || !messageFormatParsesIcu(normalizeMessageFormat(messageFormat))) {
    return countRunes(text);
  }
  try {
    return measure(text, 0, false).length;
  } catch {
    return countRunes(text);
  }
}

/** How many characters a translation is over its limit: 0 when it fits or has no limit. */
export function charactersOverLimit(
  text: string,
  maxLength: number | null | undefined,
  messageFormat?: string | null,
) {
  if (maxLength == null || maxLength <= 0 || text.length <= maxLength) {
    return 0;
  }
  return Math.max(0, translationLength(text, messageFormat) - maxLength);
}

/**
 * Where the last `count` characters of a text start. It moves back to the start of a letter that is
 * made of several characters, such as a Thai letter with its vowel sign or a family emoji.
 */
export function lastCharactersStart(text: string, count: number) {
  if (count <= 0) {
    return text.length;
  }
  let start = text.length;
  for (let left = count; left > 0 && start > 0; left -= 1) {
    start -= 1;
    if (start > 0 && text.codePointAt(start - 1)! > 0xffff) {
      start -= 1;
    }
  }
  if (start === 0 || typeof Intl.Segmenter !== "function") {
    return start;
  }
  return new Intl.Segmenter().segment(text).containing(start)?.index ?? start;
}

const LENGTH_FINDING = /^Translation exceeds (\d+) characters\.?$/;

/** The limit that a length check names in its message, which QA writes in English. */
export function limitInLengthMessage(message: string) {
  const limit = LENGTH_FINDING.exec(message.trim())?.[1];
  return limit ? Number(limit) : undefined;
}
