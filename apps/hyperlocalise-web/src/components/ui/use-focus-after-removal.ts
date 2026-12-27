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
import { type RefObject, useLayoutEffect, useRef } from "react";

/**
 * Keeps focus when an item is removed with its own button, which goes away with it. Call the
 * returned function with the item's index as it is removed. Once it is gone, focus goes to the
 * button of the item now in its place, else to the last one, else to `fallback`.
 */
export function useFocusAfterRemoval({
  listRef,
  buttonSelector,
  count,
  fallback,
}: {
  listRef: RefObject<HTMLElement | null>;
  /** Finds the items' remove buttons in the list. */
  buttonSelector: string;
  /** How many items there are now. */
  count: number;
  /** Gets focus when no item is left. */
  fallback?: RefObject<HTMLElement | null>;
}) {
  const removedIndex = useRef<number | null>(null);

  // One removal can take other items with it, so the next button is known only afterwards.
  useLayoutEffect(() => {
    const index = removedIndex.current;
    removedIndex.current = null;
    // Focus that is somewhere by now is not taken from there.
    if (index === null || document.activeElement !== document.body) return;
    const buttons = listRef.current?.querySelectorAll<HTMLElement>(buttonSelector);
    const next = buttons?.[Math.min(index, buttons.length - 1)] ?? fallback?.current;
    next?.focus();
  }, [count, listRef, buttonSelector, fallback]);

  return (index: number) => {
    removedIndex.current = index;
  };
}
