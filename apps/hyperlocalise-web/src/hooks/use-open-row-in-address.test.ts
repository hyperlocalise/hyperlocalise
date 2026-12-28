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
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useOpenRowInAddress } from "./use-open-row-in-address";

const PAGE = "/org/acme/qa";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

beforeEach(() => window.history.replaceState(null, "", PAGE));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("opens the row of a link, and closes it without leaving the page", () => {
  window.history.replaceState(null, "", `${PAGE}?tab=all&finding=2`);
  const back = vi.spyOn(window.history, "back");
  const { result } = renderHook(() => useOpenRowInAddress("finding"));
  expect(result.current[0]).toBe("2");

  act(() => result.current[1](null));
  expect(result.current[0]).toBeNull();
  expect(window.location.search).toBe("?tab=all");
  expect(back).not.toHaveBeenCalled();
});

it("adds one step for the panel, however many rows it goes through", () => {
  const push = vi.spyOn(window.history, "pushState");
  const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
  const { result } = renderHook(() => useOpenRowInAddress("finding"));
  act(() => result.current[1]("1"));
  act(() => result.current[1]("2"));
  expect(window.location.search).toBe("?finding=2");
  expect(push).toHaveBeenCalledTimes(1);

  act(() => result.current[1](null));
  expect(back).toHaveBeenCalledTimes(1);
});
