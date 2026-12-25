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
import { useCallback, useRef } from "react";

/**
 * How many rows before the end the next page is requested. Half the default page,
 * so the next page is usually in before the reader gets there.
 */
export const EDITOR_LIST_PREFETCH_ROWS = 25;

export function isNearEndOfVirtualList(input: {
  lastVisibleIndex: number | undefined;
  itemCount: number;
  prefetchDistance: number;
}) {
  if (input.lastVisibleIndex == null || input.itemCount === 0) {
    return false;
  }

  return input.lastVisibleIndex >= Math.max(input.itemCount - input.prefetchDistance, 0);
}

/**
 * Whether to ask for the next page. `requestPending` is a request already made for
 * the rows now loaded: it settles once more rows arrive or the reader leaves the end.
 */
export function planNearEndPageRequest(input: {
  isNearEnd: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  requestPending: boolean;
}) {
  return input.isNearEnd && input.hasMore && !input.isLoadingMore && !input.requestPending;
}

/**
 * Infinite scroll: asks for the next page while the viewport is within
 * `prefetchDistance` rows of the end. A page that leaves the reader still near the
 * end (a short page, a fast scroll) asks for the one after it straight away.
 */
export function useNearEndPagination({
  hasMore,
  isLoadingMore = false,
  itemCount,
  prefetchDistance,
  onNearEnd,
}: {
  hasMore: boolean;
  isLoadingMore?: boolean;
  itemCount: number;
  prefetchDistance: number;
  /** Return `false` when no fetch started, so the next check can ask again. */
  onNearEnd?: () => boolean | void;
}) {
  // The item count the last request was made at. More rows settle it. A failed
  // fetch does not, so a page that keeps failing is not requested in a loop.
  const requestedAtCountRef = useRef<number | null>(null);

  return useCallback(
    (items: Array<{ index: number }>) => {
      const isNearEnd = isNearEndOfVirtualList({
        lastVisibleIndex: items.at(-1)?.index,
        itemCount,
        prefetchDistance,
      });
      if (!isNearEnd || requestedAtCountRef.current !== itemCount) {
        requestedAtCountRef.current = null;
      }
      const request = planNearEndPageRequest({
        isNearEnd,
        hasMore,
        isLoadingMore,
        requestPending: requestedAtCountRef.current !== null,
      });
      if (!request) return;
      requestedAtCountRef.current = itemCount;
      if (onNearEnd?.() === false) {
        requestedAtCountRef.current = null;
      }
    },
    [hasMore, isLoadingMore, itemCount, onNearEnd, prefetchDistance],
  );
}
