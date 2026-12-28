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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { onRequestFailed } from "./connection-events";
import { watchedFetch } from "./watched-fetch";

const failed = vi.fn();
let stop: () => void;
beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  stop = onRequestFailed(failed);
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("watchedFetch", () => {
  it("tells the app when there is no answer, and still fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(watchedFetch("/a")).rejects.toThrow("Failed to fetch");
    expect(failed).toHaveBeenCalledOnce();
  });

  it.each([
    [502, 1],
    [503, 1],
    [500, 0],
    [404, 0],
    [200, 0],
  ])("answer %i counts as down %i times", async (status, times) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
    expect((await watchedFetch("/a")).status).toBe(status);
    expect(failed).toHaveBeenCalledTimes(times);
  });

  it("ignores a request that the app gave up", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("", "AbortError")));
    await expect(watchedFetch("/a", { signal: AbortSignal.abort() })).rejects.toThrow();
    expect(failed).not.toHaveBeenCalled();
  });
});
