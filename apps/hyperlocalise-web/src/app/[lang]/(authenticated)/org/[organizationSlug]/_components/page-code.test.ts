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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { loadPageCodeWhileIdle, pageCode } from "./page-code";

const loaded: string[] = [];

describe("loadPageCodeWhileIdle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    loaded.length = 0;
    for (const page of Object.keys(pageCode) as (keyof typeof pageCode)[]) {
      vi.spyOn(pageCode, page).mockImplementation(async () => {
        loaded.push(page);
        // One that fails must not hold up the rest.
        throw new Error("offline");
      });
    }
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("lets the open page load first, then loads the others one by one", async () => {
    loadPageCodeWhileIdle();
    await vi.advanceTimersByTimeAsync(1_900);
    expect(loaded).toEqual([]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(loaded.slice(0, 2)).toEqual(["projects", "jobs"]);
    expect(new Set(loaded).size).toBe(loaded.length);
    expect(loaded).not.toContain("projectFileEditor");
  });

  it("stops when asked", async () => {
    const stop = loadPageCodeWhileIdle();
    await vi.advanceTimersByTimeAsync(2_300);
    const before = loaded.length;
    stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(loaded).toHaveLength(before);
  });
});
