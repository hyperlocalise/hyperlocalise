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
import { describe, expect, it, vi } from "vite-plus/test";

import { runBulk } from "./run-bulk";

describe("runBulk", () => {
  it("sends batches and reports a count after each one", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const onProgress = vi.fn();

    const result = await runBulk({ items: [1, 2, 3, 4, 5], batchSize: 2, run, onProgress });

    expect(run.mock.calls.map(([batch]) => batch)).toEqual([[1, 2], [3, 4], [5]]);
    expect(onProgress.mock.calls.map(([progress]) => progress.completed)).toEqual([0, 2, 4, 5]);
    expect(result).toMatchObject({ succeeded: [1, 2, 3, 4, 5], failed: [], skipped: [] });
  });

  it("goes on after a failure and returns the items that failed", async () => {
    const cause = new Error("locked");
    const onProgress = vi.fn();

    const result = await runBulk({
      items: ["a", "b", "c"],
      run: async ([item]) => {
        if (item === "b") throw cause;
      },
      onProgress,
    });

    expect(result).toEqual({
      succeeded: ["a", "c"],
      failed: ["b"],
      skipped: [],
      firstError: cause,
    });
    expect(onProgress).toHaveBeenLastCalledWith({ completed: 3, failed: 1, total: 3 });
  });

  it("counts the items a request reports as failed, and keeps the rest of its batch", async () => {
    const onProgress = vi.fn();

    const result = await runBulk({
      items: ["a", "b", "c"],
      batchSize: 2,
      run: async (batch) => ({ refused: batch.filter((item) => item === "b") }),
      failedItems: (response) => response.refused,
      onProgress,
    });

    expect(result).toMatchObject({ succeeded: ["a", "c"], failed: ["b"], skipped: [] });
    expect(onProgress).toHaveBeenLastCalledWith({ completed: 3, failed: 1, total: 3 });
  });

  it("stops before the next batch when aborted and says what was not tried", async () => {
    const controller = new AbortController();

    const result = await runBulk({
      items: [1, 2, 3],
      signal: controller.signal,
      run: async () => controller.abort(),
    });

    expect(result).toMatchObject({ succeeded: [1], failed: [], skipped: [2, 3] });
  });
});
