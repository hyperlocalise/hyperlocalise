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
import { useEffect, type RefObject } from "react";

import { wordsMatcher, type SearchMatcher } from "@/components/ui/search-match-ranges";

import { SEARCH_HIGHLIGHT } from "./project-files-tree-styles";

const NAME_PARTS = 2;

/** The highlight of every tree on the page: the browser keeps one for each name. */
function sharedHighlight(): Highlight {
  const current = CSS.highlights.get(SEARCH_HIGHLIGHT);
  if (current) return current;
  const highlight = new Highlight();
  CSS.highlights.set(SEARCH_HIGHLIGHT, highlight);
  return highlight;
}

/** Ranges of the matches in a text that is drawn in several pieces, one after the other. */
function rangesIn(pieces: readonly Text[], from: number, matcher: SearchMatcher): Range[] {
  const matches = matcher(
    pieces
      .map(({ data }) => data)
      .join("")
      .slice(from),
  ).map(({ start, end }) => ({ start: start + from, end: end + from }));
  let position = 0;
  return pieces.flatMap((piece) => {
    const offset = position;
    position += piece.length;
    return matches
      .filter(({ start, end }) => start < position && end > offset)
      .map(({ start, end }) => {
        const range = new Range();
        range.setStart(piece, Math.max(start - offset, 0));
        range.setEnd(piece, Math.min(end - offset, piece.length));
        return range;
      });
  });
}

function rowRanges(row: HTMLElement, matcher: SearchMatcher): Range[] {
  const pieces = Array.from(
    row.querySelectorAll('[data-item-section="decoration"] span span'),
    (span) => (span.firstChild instanceof Text ? span.firstChild : null),
  );
  const name = pieces.slice(0, NAME_PARTS).filter((piece) => piece !== null);
  const ranges = rangesIn(name, 0, matcher);
  // The folder comes last, after the status. The status is not a part of what the search reads.
  const place = pieces[NAME_PARTS];
  if (!place) return ranges;
  const folderStart = place.data.lastIndexOf(" · ") + 1;
  const folder = place.data.slice(folderStart).replace(/^· /, "");
  return folder && row.dataset.sourcePath?.includes(`${folder}/`)
    ? [...ranges, ...rangesIn([place], folderStart, matcher)]
    : ranges;
}

/**
 * Marks what a search found in the rows of the tree. The tree draws its rows itself, outside React,
 * so `SearchMatch` can't. A browser without highlights shows the rows without marks.
 */
export function useTreeSearchMarks(containerRef: RefObject<HTMLElement | null>, query: string) {
  useEffect(() => {
    const matcher = wordsMatcher(query);
    const root = containerRef.current?.querySelector("file-tree-container")?.shadowRoot;
    if (!matcher || !root || !("highlights" in CSS)) return;
    const highlight = sharedHighlight();
    let marked: Range[] = [];
    const clear = () => {
      for (const range of marked) highlight.delete(range);
    };
    const mark = () => {
      clear();
      marked = Array.from(root.querySelectorAll<HTMLElement>('[data-type="item"]')).flatMap((row) =>
        rowRanges(row, matcher),
      );
      for (const range of marked) highlight.add(range);
    };
    mark();
    // Rows come and go while people scroll.
    const observer = new MutationObserver(mark);
    observer.observe(root, { childList: true, characterData: true, subtree: true });
    return () => {
      observer.disconnect();
      clear();
    };
  }, [containerRef, query]);
}
