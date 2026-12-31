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
import { useVirtualizer } from "@tanstack/react-virtual";
import type { RefObject } from "react";

/** A short file is drawn whole, so that the browser can search in it. */
const DRAWN_WHOLE = 200;

/**
 * The rows of a long file that are near the screen, and the room to leave for those before and after
 * them. Drawing thousands of rows takes more than a second and makes scrolling stop.
 */
export function useRowsInView(
  count: number,
  rowHeight: number,
  scrollRef: RefObject<HTMLElement | null>,
) {
  "use no memo";
  const isLong = count > DRAWN_WHOLE;
  const virtualizer = useVirtualizer({
    count,
    enabled: isLong,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
  });
  if (!isLong) {
    return {
      indexes: Array.from({ length: count }, (_, index) => index),
      before: 0,
      after: 0,
      measureRow: undefined,
    };
  }
  const items = virtualizer.getVirtualItems();
  return {
    indexes: items.map((item) => item.index),
    before: items[0]?.start ?? 0,
    after: virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0),
    /** The `ref` of a row, which also needs its index in `data-index`. */
    measureRow: virtualizer.measureElement,
  };
}
