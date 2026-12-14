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
// @vitest-environment happy-dom

import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  isNearEndOfVirtualList,
  planNearEndPageRequest,
  useNearEndPagination,
} from "./content-editor-near-end-pagination";

describe("isNearEndOfVirtualList", () => {
  it("treats the last prefetch window as the end", () => {
    expect(
      isNearEndOfVirtualList({ lastVisibleIndex: 40, itemCount: 50, prefetchDistance: 10 }),
    ).toBe(true);
    expect(
      isNearEndOfVirtualList({ lastVisibleIndex: 39, itemCount: 50, prefetchDistance: 10 }),
    ).toBe(false);
  });
});

describe("planNearEndPageRequest", () => {
  it("requests the next page near the end when nothing is pending", () => {
    expect(
      planNearEndPageRequest({
        isNearEnd: true,
        hasMore: true,
        isLoadingMore: false,
        requestPending: false,
      }),
    ).toBe(true);
  });

  it("waits for the pending request or the fetch in flight", () => {
    expect(
      planNearEndPageRequest({
        isNearEnd: true,
        hasMore: true,
        isLoadingMore: false,
        requestPending: true,
      }),
    ).toBe(false);
    expect(
      planNearEndPageRequest({
        isNearEnd: true,
        hasMore: true,
        isLoadingMore: true,
        requestPending: false,
      }),
    ).toBe(false);
  });

  it("does nothing away from the end or after the last page", () => {
    expect(
      planNearEndPageRequest({
        isNearEnd: false,
        hasMore: true,
        isLoadingMore: false,
        requestPending: false,
      }),
    ).toBe(false);
    expect(
      planNearEndPageRequest({
        isNearEnd: true,
        hasMore: false,
        isLoadingMore: false,
        requestPending: false,
      }),
    ).toBe(false);
  });
});

describe("useNearEndPagination", () => {
  const nearEnd = (itemCount: number) => [{ index: itemCount - 1 }];

  it("asks for the next page again when a page leaves the reader at the end", () => {
    const onNearEnd = vi.fn(() => true);
    const { result, rerender } = renderHook(
      ({ itemCount, isLoadingMore }) =>
        useNearEndPagination({
          hasMore: true,
          isLoadingMore,
          itemCount,
          prefetchDistance: 10,
          onNearEnd,
        }),
      { initialProps: { itemCount: 20, isLoadingMore: false } },
    );

    result.current(nearEnd(20));
    result.current(nearEnd(20));
    expect(onNearEnd).toHaveBeenCalledTimes(1);

    rerender({ itemCount: 20, isLoadingMore: true });
    result.current(nearEnd(20));
    expect(onNearEnd).toHaveBeenCalledTimes(1);

    // The page arrived but the viewport still shows the end: keep loading.
    rerender({ itemCount: 25, isLoadingMore: false });
    result.current(nearEnd(25));
    expect(onNearEnd).toHaveBeenCalledTimes(2);
  });

  it("does not retry a page that failed while the item count stays the same", () => {
    const onNearEnd = vi.fn(() => true);
    const { result, rerender } = renderHook(
      ({ isLoadingMore }) =>
        useNearEndPagination({
          hasMore: true,
          isLoadingMore,
          itemCount: 20,
          prefetchDistance: 10,
          onNearEnd,
        }),
      { initialProps: { isLoadingMore: false } },
    );

    result.current(nearEnd(20));
    rerender({ isLoadingMore: true });
    rerender({ isLoadingMore: false });
    result.current(nearEnd(20));
    expect(onNearEnd).toHaveBeenCalledTimes(1);

    // Scrolling away and back asks again.
    result.current([{ index: 2 }]);
    result.current(nearEnd(20));
    expect(onNearEnd).toHaveBeenCalledTimes(2);
  });

  it("asks again on the next check when no fetch started", () => {
    const onNearEnd = vi.fn(() => false);
    const { result } = renderHook(() =>
      useNearEndPagination({ hasMore: true, itemCount: 20, prefetchDistance: 10, onNearEnd }),
    );
    result.current(nearEnd(20));
    result.current(nearEnd(20));
    expect(onNearEnd).toHaveBeenCalledTimes(2);
  });
});
