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
import { describe, expect, it, vi } from "vite-plus/test";

import { useAfterReload } from "./use-after-reload";

function setup() {
  const onLoaded = vi.fn();
  const hook = renderHook(
    (props: { isLoading: boolean; scope: string }) =>
      useAfterReload<string>({ ...props, onLoaded }),
    { initialProps: { isLoading: false, scope: "a" } },
  );
  return { onLoaded, ...hook };
}

describe("useAfterReload", () => {
  it("waits until the list has loaded again", () => {
    const { result, rerender, onLoaded } = setup();
    act(() => {
      result.current.start("saved");
      rerender({ isLoading: true, scope: "a" });
    });
    expect(result.current.change).toBe("saved");
    expect(onLoaded).not.toHaveBeenCalled();

    rerender({ isLoading: false, scope: "a" });
    expect(onLoaded).toHaveBeenCalledExactlyOnceWith("saved");
    expect(result.current.change).toBeNull();
  });

  it("says it at once when nothing loads", () => {
    const { result, onLoaded } = setup();
    act(() => result.current.start("saved"));
    expect(onLoaded).toHaveBeenCalledExactlyOnceWith("saved");
  });

  it("forgets the change when another string opens", () => {
    const { result, rerender, onLoaded } = setup();
    act(() => {
      result.current.start("saved");
      rerender({ isLoading: true, scope: "a" });
    });
    rerender({ isLoading: true, scope: "b" });
    rerender({ isLoading: false, scope: "b" });
    rerender({ isLoading: false, scope: "a" });
    expect(onLoaded).not.toHaveBeenCalled();
  });
});
