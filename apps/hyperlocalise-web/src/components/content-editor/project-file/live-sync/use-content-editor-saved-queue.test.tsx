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
import { hashKey, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import type { ContentEditorLiveSync } from "./content-editor-live-sync";
import type { ContentEditorSavedQueues } from "./content-editor-saved-queues";
import { useContentEditorSavedQueue } from "./use-content-editor-saved-queue";

const queryKey = ["project-file-content-editor-queue", "acme"];
const saved = { page: { segments: [{ externalStringId: "a" }] }, targets: [{ targets: {} }] };

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const savedQueues = { load: vi.fn().mockResolvedValue(saved), remove: vi.fn() };
  const liveSync = { acceptQueueTargets: vi.fn() };
  let settle: { resolve: (page: unknown) => void; reject: (error: Error) => void };
  const read = queryClient
    .fetchQuery({
      queryKey,
      queryFn: () => new Promise((resolve, reject) => (settle = { resolve, reject })),
    })
    .catch(() => undefined);
  renderHook(
    () =>
      useContentEditorSavedQueue({
        queryKey,
        enabled: true,
        savedQueues: savedQueues as unknown as ContentEditorSavedQueues,
        liveSync: liveSync as unknown as ContentEditorLiveSync,
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    },
  );
  return { queryClient, savedQueues, liveSync, read, settle: () => settle };
}

describe("useContentEditorSavedQueue", () => {
  it("shows the kept list until the current one arrives", async () => {
    const { queryClient, liveSync, read, settle } = setup();
    await waitFor(() =>
      expect(queryClient.getQueryData(queryKey)).toEqual({
        pages: [saved.page],
        pageParams: [{ offset: 0 }],
      }),
    );
    expect(liveSync.acceptQueueTargets).toHaveBeenCalledWith(saved.targets);
    expect(queryClient.getQueryState(queryKey)?.fetchStatus).toBe("fetching");
    settle().resolve("current");
    await read;
    expect(queryClient.getQueryData(queryKey)).toBe("current");
  });

  it("forgets a list the person may no longer read, and does not show it", async () => {
    const { queryClient, savedQueues, read, settle } = setup();
    let load = (_queue: unknown) => {};
    savedQueues.load.mockReturnValue(new Promise((resolve) => (load = resolve)));
    settle().reject(new GoSvcClientError({ status: 403, message: "forbidden" } as never));
    await read;
    load(saved);
    expect(savedQueues.remove).toHaveBeenCalledWith(hashKey(queryKey));
    expect(queryClient.getQueryState(queryKey)?.status).toBe("error");
  });
});
