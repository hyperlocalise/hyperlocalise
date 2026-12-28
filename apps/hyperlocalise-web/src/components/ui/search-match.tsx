"use client";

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
import { createContext, useContext, type ReactNode } from "react";

import type { SearchMatcher, SearchRange } from "./search-match-ranges";

/**
 * The marker, for text drawn outside React, such as in the editor. Use `SearchMatch` everywhere
 * else. It has no padding, which would push letters apart that belong together, as in Arabic.
 */
export const searchMatchClassName =
  "rounded-xs bg-search-match box-decoration-clone text-search-match-foreground forced-colors:bg-[Mark] forced-colors:text-[MarkText]";

const SearchMatcherContext = createContext<SearchMatcher | null>(null);

/**
 * Marks what a search found in the list inside it. Pass null while nothing is searched. Put it around
 * the results only, not around the search field or the panels beside them.
 */
export function SearchMatchProvider({
  matcher,
  children,
}: {
  matcher: SearchMatcher | null;
  children: ReactNode;
}) {
  return <SearchMatcherContext value={matcher}>{children}</SearchMatcherContext>;
}

/** What finds the matches of the search around this, or null while nothing is searched. */
export function useSearchMatcher(): SearchMatcher | null {
  return useContext(SearchMatcherContext);
}

const NO_RANGES: readonly SearchRange[] = [];

/** What the search around this found in a text. */
export function useSearchMatches(text: string): readonly SearchRange[] {
  const matcher = useSearchMatcher();
  return matcher ? matcher(text) : NO_RANGES;
}

/** Draws a text in pieces: `mark` draws a match, and `plain` the text between two of them. */
export function drawSearchMatches(
  text: string,
  ranges: readonly SearchRange[],
  plain: (piece: { start: number; end: number }) => ReactNode,
): ReactNode {
  const pieces: ReactNode[] = [];
  let cursor = 0;
  for (const { start, end } of ranges) {
    if (start === end) continue;
    if (cursor < start) pieces.push(plain({ start: cursor, end: start }));
    pieces.push(
      <mark key={`match-${start}`} data-slot="search-match" className={searchMatchClassName}>
        {plain({ start, end })}
      </mark>,
    );
    cursor = end;
  }
  if (cursor < text.length) pieces.push(plain({ start: cursor, end: text.length }));
  return pieces;
}

/**
 * A text with the words that the search found marked. It takes the search from the
 * `SearchMatchProvider` around it, and is plain text without one.
 */
export function SearchMatch({
  text,
  ranges,
}: {
  text: string;
  /** For a part of a longer text: what was found in this part, from `clipRanges`. */
  ranges?: readonly SearchRange[];
}) {
  const found = useSearchMatches(text);
  const matches = ranges ?? found;
  if (matches.length === 0) return text;
  return drawSearchMatches(text, matches, ({ start, end }) => text.slice(start, end));
}
