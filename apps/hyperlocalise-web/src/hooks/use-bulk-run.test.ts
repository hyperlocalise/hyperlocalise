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

import { useBulkRun } from "./use-bulk-run";

describe("useBulkRun", () => {
  it("makes a second run wait, and keeps the first one's progress and Stop working", async () => {
    const { result } = renderHook(() => useBulkRun<"ignore" | "promote">());
    const first = Promise.withResolvers<void>();
    const second = Promise.withResolvers<void>();
    const runFirst = vi.fn(() => first.promise);
    const runSecond = vi.fn(() => second.promise);

    let firstResult!: ReturnType<typeof result.current.run<string>>;
    let secondResult!: ReturnType<typeof result.current.run<string>>;
    act(() => {
      firstResult = result.current.run("ignore", { items: ["a", "b"], run: runFirst });
    });
    act(() => {
      secondResult = result.current.run("promote", { items: ["c"], run: runSecond });
    });
    expect(runSecond).not.toHaveBeenCalled();
    expect(result.current.action).toBe("ignore");

    act(() => result.current.stop());
    await act(async () => {
      first.resolve();
      await firstResult;
    });
    expect(await firstResult).toMatchObject({ succeeded: ["a"], skipped: ["b"] });

    // Stop was for the first run only.
    await vi.waitFor(() => expect(runSecond).toHaveBeenCalledTimes(1));
    expect(result.current).toMatchObject({ action: "promote", isStopping: false, isRunning: true });

    await act(async () => {
      second.resolve();
      await secondResult;
    });
    expect(await secondResult).toMatchObject({ succeeded: ["c"] });
    expect(result.current.isRunning).toBe(false);
  });
});
