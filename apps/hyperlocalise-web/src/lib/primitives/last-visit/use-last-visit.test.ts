// @vitest-environment happy-dom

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
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { useLastVisit, useLoadingRows } from "./use-last-visit";

describe("useLoadingRows", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  const rowsAfter = (count: number) => {
    renderHook(() => useLoadingRows("acme:list", count)).unmount();
    return renderHook(() => useLoadingRows("acme:list", null)).result.current;
  };

  it("shows three rows on the first visit", () => {
    expect(renderHook(() => useLoadingRows("acme:list", null)).result.current).toBe(3);
  });

  it.each([
    [5, 5],
    [40, 8],
    [0, 1],
  ])("shows for %i rows on the last visit %i", (count, expected) => {
    expect(rowsAfter(count)).toBe(expected);
  });

  it("ignores what is not a number, and other lists", () => {
    localStorage.setItem("hyperlocalise:last-visit:v1:acme:list", "many");
    expect(renderHook(() => useLastVisit("acme:list", null)).result.current).toBeNull();
    expect(rowsAfter(6)).toBe(6);
    expect(renderHook(() => useLoadingRows("other:list", null)).result.current).toBe(3);
  });
});
