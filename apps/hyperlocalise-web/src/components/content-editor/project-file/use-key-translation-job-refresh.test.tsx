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

import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import {
  ContentEditorQueueSync,
  registerContentEditorQueueSync,
} from "./queue-sync/content-editor-queue-sync";
import {
  queueTestData,
  queueTestPage,
  queueTestRows,
  queueTestServer,
} from "./queue-sync/content-editor-queue-sync.fixture";
import { useKeyTranslationJobRefresh } from "./use-key-translation-job-refresh";

const scope = { organizationSlug: "acme", projectId: "project-1" };

function setup(
  statuses: string[],
  options?: {
    rowsCanMove?: boolean;
    onJobEnded?: (jobId: string, job: { status: string }) => void;
  },
) {
  const get = vi.fn(async () => ({ job: { status: statuses.shift() ?? "succeeded" } }));
  const goSvcClient = { job: { get } } as unknown as GoSvcClient;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // A list cached for another filter, which nothing shows.
  const cachedKey = ["project-file-content-editor-queue", "acme", "project-1", "*", "tag-filter"];
  // The list open in the editor, grouped: a job can change any group's summary.
  const openKey = ["project-file-content-editor-queue", "acme", "project-1", "en.json", "open"];
  const targetKey = ["project-file-content-editor-segment-target", "acme", "project-1", "*", "x"];
  queryClient.setQueryData(cachedKey, queueTestData([queueTestPage(queueTestRows(0, 1), 0)]));
  queryClient.setQueryData(openKey, queueTestData([queueTestPage(queueTestRows(0, 3), 0)]));
  queryClient.setQueryData(targetKey, { text: "" });
  const unobserve = new QueryObserver(queryClient, { queryKey: openKey, enabled: false }).subscribe(
    () => undefined,
  );
  const fetchPage = vi.fn(async (param: { offset: number }) =>
    queueTestServer(() => queueTestRows(0, 3))(param),
  );
  const sync = new ContentEditorQueueSync(queryClient, () => Date.now());
  sync.configure({
    scope,
    queryKey: openKey,
    fetchPage,
    rowsCanMove: options?.rowsCanMove ?? false,
    grouped: true,
  });
  const unregister = registerContentEditorQueueSync(queryClient, sync);
  cleanups.push(unobserve, unregister);

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () =>
      useKeyTranslationJobRefresh({
        organizationSlug: "acme",
        projectId: "project-1",
        goSvcClient,
        onJobEnded: options?.onJobEnded,
      }),
    { wrapper },
  );
  return {
    follow: result.current,
    get,
    queryClient,
    cachedKey,
    openKey,
    targetKey,
    fetchPage,
    sync,
  };
}

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers();
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("useKeyTranslationJobRefresh", () => {
  it("reloads the project's strings while the job runs and stops polling once it ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { follow, get, queryClient, cachedKey, openKey, targetKey } = setup([
      "running",
      "succeeded",
    ]);

    act(() => follow("job-1"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    // Lists nothing shows are dropped and load fresh when opened; the open one stays.
    await waitFor(() => expect(queryClient.getQueryState(cachedKey)).toBeUndefined());
    expect(queryClient.getQueryData(openKey)).toBeDefined();
    expect(queryClient.getQueryState(targetKey)?.isInvalidated).toBe(true);

    await advance(3000);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));

    await advance(9000);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledWith("acme", "job-1");
  });

  it("reads the open list's pages at most every so often while the job runs, and once when it ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { follow, get, fetchPage } = setup(["running", "running", "running", "succeeded"]);

    act(() => follow("job-1"));
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(1));

    // Two more polls of a running job within the throttle: the strings reload, the pages do not.
    await advance(3000);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await advance(3000);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
    expect(fetchPage).toHaveBeenCalledTimes(1);

    // The job ends: the list reads its pages once more, whatever the throttle.
    await advance(3000);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(2));

    await advance(30_000);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("starts a filtered list's next page earlier by the job's strings between full reads", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { follow, get, fetchPage, openKey, sync } = setup(["running", "running"], {
      rowsCanMove: true,
    });

    act(() => follow("job-1", ["s-1", "s-2", "not-loaded"]));
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(1));

    // The job writes s-1 and s-2 after that read; the list is not read again within the
    // throttle, so without the job's strings the next page would skip the rows moving up.
    await advance(3000);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(fetchPage).toHaveBeenCalledTimes(1);
    // Only the strings the list has loaded count.
    await waitFor(() =>
      expect(sync.prepareFetch(openKey, { offset: 3 }).param).toEqual({ offset: 1 }),
    );
  });

  it("reports each job once, when it ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onJobEnded = vi.fn();
    // The polls of the two jobs take turns, job-1 first.
    const { follow } = setup(["running", "running", "failed", "running", "succeeded"], {
      onJobEnded,
    });

    act(() => {
      follow("job-1");
      follow("job-2");
    });
    await advance(100);
    expect(onJobEnded).not.toHaveBeenCalled();

    await advance(3000);
    await waitFor(() => expect(onJobEnded).toHaveBeenCalledTimes(1));
    expect(onJobEnded).toHaveBeenCalledWith("job-1", { status: "failed" });

    await advance(3000);
    await waitFor(() => expect(onJobEnded).toHaveBeenCalledTimes(2));
    expect(onJobEnded).toHaveBeenLastCalledWith("job-2", { status: "succeeded" });

    await advance(9000);
    expect(onJobEnded).toHaveBeenCalledTimes(2);
  });
});
