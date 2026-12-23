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
import { useEffect, useRef, useState } from "react";

/**
 * The highlighted option of the slash and mention lists. The editor keeps focus while a list is
 * open, so the browser does not scroll the list to the highlighted option for us.
 */
export function useMarkdownSuggestionHighlight(items: readonly unknown[]) {
  const listRef = useRef<HTMLDivElement>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    setSelectedIndex(0);
    // Only the list may move here: when it opens it is not in place yet, and scrollIntoView would
    // scroll the page to it.
    const viewport = listRef.current?.closest("[data-slot=scroll-area-viewport]");
    if (viewport) {
      viewport.scrollTop = 0;
    }
  }, [items]);

  /** Moves the highlight for an arrow key, around the ends, and scrolls it into view. */
  function moveSelection(step: 1 | -1) {
    if (items.length === 0) {
      return;
    }
    const nextIndex = (selectedIndex + step + items.length) % items.length;
    setSelectedIndex(nextIndex);
    listRef.current
      ?.querySelectorAll('[role="option"]')
      [nextIndex]?.scrollIntoView?.({ block: "nearest" });
  }

  return { listRef, selectedIndex, setSelectedIndex, moveSelection };
}
