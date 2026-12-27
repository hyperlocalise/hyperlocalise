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
import { useCallback, useLayoutEffect, useRef } from "react";

/** Same as `--duration-move`, `--duration-enter` and `--ease-out-quint`. */
const MOVE_MS = 200;
const FADE_MS = 160;
const EASING = "cubic-bezier(0.23, 1, 0.32, 1)";

const topsOf = (list: HTMLElement) => {
  // From the top of the list, so that scrolling meanwhile doesn't count as a move.
  const listTop = list.getBoundingClientRect().top;
  return new Map(
    [...list.children].map((row) => [row, row.getBoundingClientRect().top - listTop] as const),
  );
};

/**
 * Slides the rows of a list to their new places when someone puts one of them elsewhere, so people
 * see which rows changed places. Put `ref` on the element whose children are the rows, give the
 * keys of the rows as `order`, and call `beforeMove` right before the order changes. Don't call it
 * for a move made with the keyboard: that shows at once. For people who want less motion, the rows
 * that changed places fade in instead.
 */
export function useMovedRows(order: string) {
  const ref = useRef<HTMLDivElement>(null);
  const before = useRef<ReadonlyMap<Element, number> | null>(null);

  // Measured where the rows are seen, so a second move takes over from the first halfway.
  const beforeMove = useCallback(() => {
    before.current = ref.current ? topsOf(ref.current) : null;
  }, []);

  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    if (!from || !ref.current) return;
    const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const row of from.keys()) {
      for (const animation of row.getAnimations?.() ?? []) animation.cancel();
    }
    for (const [row, top] of topsOf(ref.current)) {
      const distance = (from.get(row) ?? top) - top;
      if (distance !== 0) {
        row.animate?.(
          lessMotion ? { opacity: [0, 1] } : { transform: [`translateY(${distance}px)`, "none"] },
          { duration: lessMotion ? FADE_MS : MOVE_MS, easing: EASING },
        );
      }
    }
  }, [order]);

  return { ref, beforeMove };
}
