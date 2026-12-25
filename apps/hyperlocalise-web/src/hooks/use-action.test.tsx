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
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { useAction } from "./use-action";

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("useAction", () => {
  it("is pending until what comes after it is done too", async () => {
    const saving = deferred();
    const loading = deferred();
    const { result } = renderHook(() =>
      useAction({ run: (_id: string) => saving.promise, onDone: () => loading.promise }),
    );

    act(() => result.current.start("a"));
    expect(result.current.isPending).toBe(true);
    expect(result.current.input).toBe("a");
    await act(async () => saving.resolve());
    expect(result.current.isPending).toBe(true);
    await act(async () => loading.resolve());
    expect(result.current.isPending).toBe(false);
  });

  it("tells what failed, and stops being pending", async () => {
    const error = new Error("Offline");
    const onFail = vi.fn();
    const onDone = vi.fn();
    const { result } = renderHook(() =>
      useAction({ run: (_id: string) => Promise.reject(error), onDone, onFail }),
    );

    act(() => result.current.start("a"));
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(onFail).toHaveBeenCalledWith("a", error);
    expect(onDone).not.toHaveBeenCalled();
    expect(result.current.error).toBe(error);
    act(() => result.current.clearError());
    expect(result.current.error).toBeNull();
  });

  it("follows the last one when it is started twice", async () => {
    const runs = { a: deferred(), b: deferred() };
    const { result } = renderHook(() => useAction({ run: (id: "a" | "b") => runs[id].promise }));

    act(() => result.current.start("a"));
    act(() => result.current.start("b"));
    await act(async () => runs.a.resolve());
    expect(result.current.input).toBe("b");
    await act(async () => runs.b.resolve());
    expect(result.current.isPending).toBe(false);
  });

  it("ends with what is on screen then", async () => {
    const saving = deferred();
    const seen: string[] = [];
    const { result, rerender } = renderHook(
      ({ name }) =>
        useAction({ run: (_id: string) => saving.promise, onDone: () => void seen.push(name) }),
      { initialProps: { name: "old" } },
    );

    act(() => result.current.start("a"));
    rerender({ name: "new" });
    await act(async () => saving.resolve());
    expect(seen).toEqual(["new"]);
  });
});
