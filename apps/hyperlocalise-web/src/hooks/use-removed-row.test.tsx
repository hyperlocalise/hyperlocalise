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
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useRemovedRow } from "./use-removed-row";

type Item = { id: string };
const keyOf = (item: Item) => item.id;
const [a, b, c] = [{ id: "a" }, { id: "b" }, { id: "c" }];

function setup(items: Item[]) {
  return renderHook(({ list }) => useRemovedRow(list, keyOf), { initialProps: { list: items } });
}

const ids = (rows: Item[]) => rows.map(keyOf).join("");

describe("useRemovedRow", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps the row in its place for two seconds after the list lost it", () => {
    const { result, rerender } = setup([a, b, c]);
    act(() => result.current.remove(b, "Removed"));
    expect(ids(result.current.rows)).toBe("abc");
    expect(result.current.markAt("b")).not.toBeNull();
    expect(result.current.markAt("a")).toBeNull();

    rerender({ list: [a, c] });
    expect(ids(result.current.rows)).toBe("abc");

    act(() => void vi.advanceTimersByTime(2000));
    expect(ids(result.current.rows)).toBe("ac");
    expect(result.current.markAt("b")).toBeNull();
  });

  it("keeps the last row of a list, so the empty screen waits", () => {
    const { result, rerender } = setup([a]);
    act(() => result.current.remove(a, "Removed"));
    rerender({ list: [] });
    expect(ids(result.current.rows)).toBe("a");
    act(() => void vi.advanceTimersByTime(2000));
    expect(result.current.rows).toEqual([]);
  });

  it("gives the second removed row its own two seconds", () => {
    const { result, rerender } = setup([a, b, c]);
    act(() => result.current.remove(a, "Removed"));
    rerender({ list: [b, c] });
    act(() => void vi.advanceTimersByTime(1500));
    act(() => result.current.remove(c, "Removed"));
    rerender({ list: [b] });
    act(() => void vi.advanceTimersByTime(1500));
    expect(result.current.markAt("c")).not.toBeNull();
    expect(ids(result.current.rows)).toContain("c");
  });

  it("stays until it is cleared when people can undo it", () => {
    const { result, rerender } = setup([a, b]);
    act(() => result.current.remove(a, "Archived", { canUndo: true }));
    rerender({ list: [b] });
    act(() => void vi.advanceTimersByTime(60_000));
    expect(ids(result.current.rows)).toBe("ab");
    act(() => result.current.clear());
    expect(ids(result.current.rows)).toBe("b");
  });

  it("leaves the row behind when the list shows something else", () => {
    const { result, rerender } = renderHook(
      ({ list, scope }) => useRemovedRow(list, keyOf, scope),
      { initialProps: { list: [a, b], scope: "en" } },
    );
    act(() => result.current.remove(a, "Removed", { canUndo: true }));
    rerender({ list: [c], scope: "de" });
    expect(ids(result.current.rows)).toBe("c");
    expect(result.current.markAt("a")).toBeNull();
  });
});
