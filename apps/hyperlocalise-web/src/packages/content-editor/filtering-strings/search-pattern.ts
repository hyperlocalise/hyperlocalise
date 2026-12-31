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
 */
import { RE2JS } from "re2js";

import {
  phraseMatcher,
  type SearchMatcher,
  type SearchRange,
} from "@/components/ui/search-match-ranges";

/** The largest compiled pattern that go-svc takes: `editorCatMaxPatternSize`. */
const MAX_PATTERN_SIZE = 5000;

/**
 * Whether go-svc takes the search as a regular expression. It has RE2 expressions, so this compiles
 * with re2js rather than `RegExp`, which accepts more.
 */
export function isSearchPattern(search: string): boolean {
  try {
    return RE2JS.compile(search.trim()).programSize() <= MAX_PATTERN_SIZE;
  } catch {
    return false;
  }
}

const WORD_CHARACTER = /[\p{L}\p{Nd}\p{M}_]/u;

/** By the rule of go-svc: no letter, digit or underscore right before or after it. */
function isWholeWord(text: string, { start, end }: SearchRange): boolean {
  const before = Array.from(text.slice(Math.max(0, start - 2), start)).at(-1) ?? "";
  const after = Array.from(text.slice(end, end + 2)).at(0) ?? "";
  return !WORD_CHARACTER.test(before) && !WORD_CHARACTER.test(after);
}

/**
 * Finds in the shown strings what go-svc found with the editor's search. Null when nothing is
 * searched, or when a regular expression is not finished yet.
 */
export function stringSearchMatcher(
  search: string,
  { wholeWord = false, regex = false }: { wholeWord?: boolean; regex?: boolean } = {},
): SearchMatcher | null {
  if (!regex) return phraseMatcher(search, { wholeWord });
  const expression = search.trim().normalize("NFC");
  if (!expression || !isSearchPattern(expression)) return null;
  const pattern = RE2JS.compile(expression, RE2JS.CASE_INSENSITIVE);
  return (text) => {
    const ranges: SearchRange[] = [];
    const matcher = pattern.matcher(text);
    while (matcher.find()) {
      const range = { start: matcher.start(), end: matcher.end() };
      if (range.start < range.end && (!wholeWord || isWholeWord(text, range))) ranges.push(range);
    }
    return ranges;
  };
}
