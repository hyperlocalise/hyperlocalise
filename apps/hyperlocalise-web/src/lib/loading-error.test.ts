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
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vite-plus/test";

import { loadingError } from "./loading-error";

describe("loadingError", () => {
  it("is the error of a query with nothing to show, and not of one that failed to read again", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const queryFn = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error("away"));
    const observer = new QueryObserver(queryClient, { queryKey: ["list"], queryFn });
    const stop = observer.subscribe(() => {});
    await vi.waitFor(() => expect(loadingError(observer.getCurrentResult())?.message).toBe("away"));

    queryFn.mockResolvedValueOnce("list").mockRejectedValueOnce(new Error("away again"));
    await observer.refetch();
    await observer.refetch();
    const result = observer.getCurrentResult();
    expect(result).toMatchObject({ isError: true, data: "list" });
    expect(loadingError(result)).toBeNull();
    stop();
  });
});
