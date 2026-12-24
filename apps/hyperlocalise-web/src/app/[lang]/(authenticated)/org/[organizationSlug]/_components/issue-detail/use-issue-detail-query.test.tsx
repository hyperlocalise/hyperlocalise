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

import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { useIssueDetailQuery } from "./use-issue-detail-query";

const get = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { issueSheet: { get } }, loading: false }),
}));

const sync = vi.hoisted(() => ({ isLive: false }));
vi.mock("@/lib/harmonia/use-synced-queries", () => ({
  useSyncedQuery: () => ({ ...sync, queryAfter: () => undefined, repliesAfter: () => undefined }),
}));

const REFRESH_MS = 15_000;
const LIVE_STRING_REFRESH_MS = 60_000;

function openQuery() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000, refetchOnWindowFocus: false } },
  });
  return renderHook(
    () => useIssueDetailQuery({ organizationSlug: "acme", projectId: "p", issueId: "i" }),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    },
  );
}

describe("useIssueDetailQuery", () => {
  afterEach(() => {
    vi.useRealTimers();
    get.mockReset();
    sync.isLive = false;
  });

  it("shows another person's change, keeps the query when a read fails, and closes a deleted one", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    get.mockResolvedValue({ issue: { id: "i", status: "open" } });
    const { result } = openQuery();
    await waitFor(() => expect(result.current.data?.status).toBe("open"));

    get.mockResolvedValue({ issue: { id: "i", status: "resolved" } });
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS));
    await waitFor(() => expect(result.current.data?.status).toBe("resolved"));

    get.mockRejectedValue(new GoSvcClientError({ code: "network_error", message: "Offline" }));
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS));
    expect(get).toHaveBeenCalledTimes(3);
    expect(result.current).toMatchObject({ isError: false, data: { status: "resolved" } });

    get.mockRejectedValue(
      new GoSvcClientError({ code: "issue_not_found", message: "Not found", status: 404 }),
    );
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS));
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it("with live sync, reads a query again only when it is about a string", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    sync.isLive = true;
    get.mockResolvedValue({ issue: { id: "i", status: "open", translationKeyId: null } });
    const plain = openQuery();
    await waitFor(() => expect(plain.result.current.data).toBeDefined());
    await act(() => vi.advanceTimersByTimeAsync(LIVE_STRING_REFRESH_MS * 2));
    expect(get).toHaveBeenCalledTimes(1);
    plain.unmount();

    const issue = { id: "i", status: "open", translationKeyId: "key", sourceText: "Basket" };
    get.mockResolvedValue({ issue });
    const linked = openQuery();
    await waitFor(() => expect(linked.result.current.data?.sourceText).toBe("Basket"));
    get.mockResolvedValue({ issue: { ...issue, sourceText: "Cart" } });
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS));
    expect(linked.result.current.data?.sourceText).toBe("Basket");
    await act(() => vi.advanceTimersByTimeAsync(LIVE_STRING_REFRESH_MS));
    await waitFor(() => expect(linked.result.current.data?.sourceText).toBe("Cart"));
  });
});
