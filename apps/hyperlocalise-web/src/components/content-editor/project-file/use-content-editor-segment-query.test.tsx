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
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type {
  ContentEditorQueueFilter,
  ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type { HarmoniaReads } from "@/lib/harmonia/harmonia-provider";

import { syncContentEditorQueuesAfterChange } from "./queue-sync/content-editor-queue-sync";
import { useContentEditorSegmentQuery } from "./use-content-editor-segment-query";

const fetchQueuePage = vi.hoisted(() => vi.fn());
vi.mock("./project-file-content-editor-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./project-file-content-editor-api")>()),
  fetchProjectFileContentEditorQueuePage: fetchQueuePage,
}));

const harmoniaReads = vi.hoisted(() => ({ current: null as HarmoniaReads | null }));
vi.mock("@/lib/harmonia/harmonia-provider", () => ({
  useHarmoniaReads: () => harmoniaReads.current,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const baseInput: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  enabled: boolean;
  initialQueueFilter: ContentEditorQueueFilter;
  initialQueueSort: ContentEditorQueueSort;
  initialSearch: string;
  initialQueueFilterQualifier?: string;
  initialQueueAdvanced?: ContentEditorAdvancedQueueFilter;
  pageLimit?: number;
} = {
  organizationSlug: "acme",
  projectId: "proj_1",
  sourcePath: "en.json",
  targetLocale: "fr",
  enabled: false,
  initialQueueFilter: "all",
  initialQueueSort: "file_order",
  initialSearch: "",
};

function renderQuery(initial = baseInput) {
  return renderHook((props: typeof baseInput) => useContentEditorSegmentQuery(props), {
    wrapper: ContentEditorTestProviders,
    initialProps: initial,
  });
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("useContentEditorSegmentQuery queue restore", () => {
  it("keeps local filter edits until the file identity or history changes", () => {
    const { result, rerender } = renderQuery();
    act(() => {
      result.current.setQueueFilter("untranslated");
      result.current.setSearch("checkout");
    });
    rerender(baseInput);
    expect(result.current.queueFilter).toBe("untranslated");
    expect(result.current.search).toBe("checkout");
  });

  it("reapplies URL queue params when the selected file changes", () => {
    const { result, rerender } = renderQuery();
    act(() => {
      result.current.setQueueFilter("untranslated");
      result.current.setSearch("checkout");
    });
    rerender({
      ...baseInput,
      sourcePath: "de.json",
      initialQueueFilter: "needs_review",
      initialSearch: "welcome",
    });
    expect(result.current.queueFilter).toBe("needs_review");
    expect(result.current.search).toBe("welcome");
  });

  it("reapplies restored queue params on Back/Forward", () => {
    const { result } = renderQuery();
    act(() => {
      result.current.setQueueFilter("untranslated");
      result.current.setSearch("checkout");
      result.current.setQueueSort("untranslated_first");
    });
    window.history.replaceState(
      null,
      "",
      "?sourcePath=en.json&queueFilter=needs_review&queueSort=file_order&search=welcome",
    );
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(result.current.queueFilter).toBe("needs_review");
    expect(result.current.queueSort).toBe("file_order");
    expect(result.current.search).toBe("welcome");
  });

  it("initializes qualifier and advanced filters from the URL", () => {
    window.history.replaceState(
      null,
      "",
      `?queueFilterQualifier=general_question&queueAdvanced=${encodeURIComponent(
        JSON.stringify({ stringType: "plain" }),
      )}`,
    );
    const { result, rerender } = renderQuery();
    expect(result.current.queueFilterQualifier).toBe("general_question");
    expect(result.current.queueAdvanced).toEqual({ stringType: "plain" });

    act(() => {
      result.current.setQueueFilterQualifier(undefined);
      result.current.setQueueAdvanced(undefined);
    });
    rerender({ ...baseInput, sourcePath: "de.json" });
    expect(result.current.queueFilterQualifier).toBe("general_question");
    expect(result.current.queueAdvanced).toEqual({ stringType: "plain" });
  });

  it("uses explicit qualifier props when the URL does not set them", () => {
    const { result } = renderQuery({
      ...baseInput,
      initialQueueFilterQualifier: "general_question",
      initialQueueAdvanced: { stringType: "asset" },
    });
    expect(result.current.queueFilterQualifier).toBe("general_question");
    expect(result.current.queueAdvanced).toEqual({ stringType: "asset" });
  });
});

describe("useContentEditorSegmentQuery paging", () => {
  const PAGE_SIZE = 2;
  function queuePage(offset: number) {
    return {
      segments: Array.from({ length: PAGE_SIZE }, (_, index) => ({
        externalStringId: `s-${offset + index}`,
      })),
      pagination: {
        offset,
        limit: PAGE_SIZE,
        returnedCount: PAGE_SIZE,
        totalCount: 100,
        hasMore: true,
      },
    };
  }

  it("loads the next page while a background refetch re-reads loaded pages", async () => {
    fetchQueuePage.mockImplementation(async ({ offset }: { offset: number }) => queuePage(offset));
    const { result } = renderQuery({ ...baseInput, enabled: true });
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(2));

    // The background refetch never finishes on its own.
    fetchQueuePage.mockImplementationOnce(() => new Promise(() => {}));
    act(() => {
      void result.current.contentEditorQuery.refetch();
    });
    await waitFor(() => expect(result.current.contentEditorQuery.isFetching).toBe(true));
    fetchQueuePage.mockImplementation(async ({ offset }: { offset: number }) => queuePage(offset));

    let started = false;
    act(() => {
      started = result.current.loadNextPage();
    });
    expect(started).toBe(true);
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(4));
    expect(fetchQueuePage).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 2 }));
  });
});

describe("useContentEditorSegmentQuery go-svc reads", () => {
  it("names the browser's time zone with an advanced filter, as the download does", async () => {
    const queue = vi.fn(
      async (_org: string, _project: string, _query: object, _options: object) => ({
        contentEditorQueue: {
          segments: [{ externalStringId: "s-0" }],
          pagination: { offset: 0, limit: 20, returnedCount: 1, totalCount: 1, hasMore: false },
        },
      }),
    );
    const goSvcClient = { cat: { queue } } as unknown as GoSvcClient;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    const { result } = renderQuery({
      ...baseInput,
      enabled: true,
      initialQueueAdvanced: { stringType: "plain" },
      goSvcClient,
    } as typeof baseInput);
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(1));
    expect(queue).toHaveBeenCalledWith(
      "acme",
      "proj_1",
      expect.objectContaining({ queueAdvanced: expect.any(String), timeZone: zone }),
      expect.anything(),
    );

    queue.mockClear();
    act(() => {
      result.current.setQueueAdvanced(undefined);
    });
    await waitFor(() => expect(queue).toHaveBeenCalled());
    expect(queue.mock.lastCall?.[2]).not.toHaveProperty("timeZone");
  });

  it("leaves the list as it is while a regular expression is not valid", async () => {
    const queue = vi.fn(async (_org: string, _project: string, query: { search?: string }) => ({
      contentEditorQueue: {
        segments: [{ externalStringId: `found by ${query.search}` }],
        pagination: { offset: 0, limit: 20, returnedCount: 1, totalCount: 1, hasMore: false },
      },
    }));
    const { result } = renderQuery({
      ...baseInput,
      enabled: true,
      initialSearch: "colou?r",
      initialQueueAdvanced: { regex: true },
      goSvcClient: { cat: { queue } } as unknown as GoSvcClient,
    } as typeof baseInput);
    const found = () => result.current.contentEditorFile?.segments[0]?.externalStringId;
    await waitFor(() => expect(found()).toBe("found by colou?r"));

    act(() => result.current.setSearch("colou?r("));
    await waitFor(() => expect(result.current.isSearchPending).toBe(true));
    await waitFor(() => expect(result.current.isSearchPending).toBe(false));
    expect(result.current.search).toBe("colou?r(");
    expect(result.current.debouncedSearch).toBe("colou?r");
    expect(result.current.listAdvanced).toEqual({ regex: true });
    expect(found()).toBe("found by colou?r");
    expect(queue).toHaveBeenCalledTimes(1);

    // As plain text it can be looked for.
    act(() => result.current.setQueueAdvanced(undefined));
    await waitFor(() => expect(found()).toBe("found by colou?r("));
    expect(queue.mock.lastCall?.[2]).not.toHaveProperty("queueAdvanced");

    // Turned on again, the list keeps what it last found as plain text.
    act(() => result.current.setQueueAdvanced({ regex: true, comments: "with" }));
    expect(result.current.debouncedSearch).toBe("colou?r(");
    expect(result.current.listAdvanced).toEqual({ regex: undefined, comments: "with" });
  });

  it("reads a page for a linked string without its translations, and a shown page with them", async () => {
    const queue = vi.fn(
      async (_org: string, _project: string, query: { offset: number }, _options: object) => ({
        contentEditorQueue: {
          segments: [{ externalStringId: `s-${query.offset}` }],
          pagination: {
            offset: query.offset,
            limit: 1,
            returnedCount: 1,
            totalCount: 10,
            hasMore: true,
          },
          targets: [],
        },
      }),
    );
    const goSvcClient = { cat: { queue } } as unknown as GoSvcClient;
    const onQueueTargets = vi.fn();

    const { result } = renderQuery({
      ...baseInput,
      enabled: true,
      goSvcClient,
      onQueueTargets,
    } as typeof baseInput);
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(1));
    expect(queue.mock.lastCall?.[2]).toMatchObject({ offset: 0, includeTargets: "true" });
    expect(queue.mock.lastCall?.[2]).not.toHaveProperty("afterId");

    act(() => {
      result.current.loadNextSeekPage();
    });
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(2));
    expect(queue.mock.lastCall?.[2]).toMatchObject({ offset: 1 });
    expect(queue.mock.lastCall?.[2]).not.toHaveProperty("includeTargets");

    act(() => {
      result.current.loadNextPage();
    });
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(3));
    expect(queue.mock.lastCall?.[2]).toMatchObject({
      offset: 2,
      afterId: "s-1",
      includeTargets: "true",
    });
    expect(onQueueTargets).toHaveBeenCalledTimes(2);
  });
});

describe("useContentEditorSegmentQuery next untranslated", () => {
  function goSvc(nextUntranslated: { externalStringId: string; position: number } | null) {
    const queue = vi.fn(async () => ({
      contentEditorQueue: {
        segments: [{ externalStringId: "s-0" }, { externalStringId: "s-1" }],
        pagination: { offset: 0, limit: 2, returnedCount: 2, totalCount: 90, hasMore: true },
      },
    }));
    const lookup = vi.fn(async () => ({ nextUntranslated }));
    return {
      queue,
      lookup,
      goSvcClient: { cat: { queue, nextUntranslated: lookup } } as unknown as GoSvcClient,
    };
  }

  it("asks from the end of the loaded rows, with the list's filters", async () => {
    const { goSvcClient, lookup } = goSvc({ externalStringId: "s-41", position: 41 });
    const { result } = renderQuery({
      ...baseInput,
      enabled: true,
      initialSearch: "checkout",
      goSvcClient,
    } as typeof baseInput);
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(2));

    await expect(result.current.findNextUntranslated()).resolves.toEqual({
      segmentId: "s-41",
      rowsAhead: 40,
    });
    expect(lookup).toHaveBeenCalledWith(
      "acme",
      "proj_1",
      expect.objectContaining({ offset: 2, search: "checkout", sourcePath: "en.json" }),
    );
  });

  it("asks nothing in a list only this browser can filter", async () => {
    const { goSvcClient, lookup } = goSvc({ externalStringId: "s-41", position: 41 });
    const { result } = renderQuery({
      ...baseInput,
      enabled: true,
      initialQueueFilter: "unsaved",
      goSvcClient,
    } as typeof baseInput);
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(2));

    await expect(result.current.findNextUntranslated()).resolves.toBeNull();
    expect(lookup).not.toHaveBeenCalled();
  });

  it("names another queue, and asks nothing until its rows arrive, after a new sort", async () => {
    const { goSvcClient, lookup, queue } = goSvc({ externalStringId: "s-41", position: 41 });
    const { result } = renderQuery({
      ...baseInput,
      enabled: true,
      goSvcClient,
    } as typeof baseInput);
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(2));
    const identity = result.current.queueIdentity;

    queue.mockImplementation(() => new Promise(() => {}));
    act(() => result.current.setQueueSort("file_order_desc"));

    expect(result.current.queueIdentity).not.toBe(identity);
    expect(result.current.contentEditorQuery.isPlaceholderData).toBe(true);
    expect(result.current.findNextUntranslated()).toBeUndefined();
    expect(lookup).not.toHaveBeenCalled();
  });

  it("cannot ask for a connected TMS", async () => {
    fetchQueuePage.mockResolvedValue({ segments: [], pagination: null });
    const { result } = renderQuery({ ...baseInput, enabled: true });
    await waitFor(() => expect(result.current.contentEditorQuery.isSuccess).toBe(true));
    expect(result.current.findNextUntranslated()).toBeUndefined();
  });
});

describe("useContentEditorSegmentQuery queue rows", () => {
  const PAGE_SIZE = 2;
  type Row = { externalStringId: string; groupStatus?: string; isHidden?: boolean };

  /** A server listing `rows()` in order, two at a time. */
  function serveRows(rows: () => Row[]) {
    fetchQueuePage.mockImplementation(async ({ offset }: { offset: number }) => {
      const all = rows();
      const segments = all.slice(offset, offset + PAGE_SIZE).map((row) => ({ ...row }));
      return {
        segments,
        pagination: {
          offset,
          limit: PAGE_SIZE,
          returnedCount: segments.length,
          totalCount: all.length,
          hasMore: offset + segments.length < all.length,
        },
      };
    });
  }

  const rowsFrom = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ externalStringId: `s-${index}` }));

  function renderQueue(
    input: Partial<typeof baseInput> & { grouped?: boolean } = {},
    onRender?: (file: ReturnType<typeof useContentEditorSegmentQuery>["contentEditorFile"]) => void,
  ) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = renderHook(
      (props: typeof baseInput & { grouped?: boolean }) => {
        const query = useContentEditorSegmentQuery(props);
        onRender?.(query.contentEditorFile);
        return query;
      },
      {
        wrapper: ({ children }) => (
          <ContentEditorTestProviders queryClient={queryClient}>
            {children}
          </ContentEditorTestProviders>
        ),
        initialProps: { ...baseInput, enabled: true, pageLimit: PAGE_SIZE, ...input },
      },
    );
    return { ...view, queryClient };
  }

  async function loadTwoPages(result: {
    current: ReturnType<typeof useContentEditorSegmentQuery>;
  }) {
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(2));
    act(() => {
      result.current.loadNextPage();
    });
    await waitFor(() => expect(result.current.contentEditorFile?.segments).toHaveLength(4));
    fetchQueuePage.mockClear();
  }

  const ids = (result: { current: ReturnType<typeof useContentEditorSegmentQuery> }) =>
    result.current.contentEditorFile?.segments.map((row) => row.externalStringId);
  const shownRow = (
    result: { current: ReturnType<typeof useContentEditorSegmentQuery> },
    id: string,
  ) => result.current.contentEditorFile?.segments.find((row) => row.externalStringId === id);

  afterEach(() => {
    fetchQueuePage.mockReset();
  });

  it("shows a change at once and takes it back when the server refuses it", async () => {
    serveRows(() => rowsFrom(6));
    const { result } = renderQueue();
    await loadTwoPages(result);
    const untouched = shownRow(result, "s-0");

    let handle!: ReturnType<typeof result.current.queueSync.beginRowMutation>;
    act(() => {
      handle = result.current.queueSync.beginRowMutation({
        kind: "set_hidden",
        segmentIds: ["s-3"],
        isHidden: true,
      });
    });
    expect(shownRow(result, "s-3")?.isHidden).toBe(true);
    // Rows the change does not touch keep their objects, so their cells do not render again.
    expect(shownRow(result, "s-0")).toBe(untouched);

    act(() => handle.reject());
    expect(shownRow(result, "s-3")?.isHidden).toBeUndefined();
    expect(fetchQueuePage).not.toHaveBeenCalled();
  });

  it("keeps a confirmed change without reading any page again", async () => {
    serveRows(() => rowsFrom(6));
    const { result } = renderQueue();
    await loadTwoPages(result);

    act(() => {
      result.current.queueSync
        .beginRowMutation({ kind: "set_locked", segmentIds: ["s-1", "s-2"], isLocked: true })
        .confirm();
    });

    await waitFor(() => expect(result.current.queueSync.pending.size).toBe(0));
    expect(shownRow(result, "s-1")?.isLocked).toBe(true);
    expect(shownRow(result, "s-2")?.isLocked).toBe(true);
    expect(ids(result)).toEqual(["s-0", "s-1", "s-2", "s-3"]);
    expect(fetchQueuePage).not.toHaveBeenCalled();
    expect(result.current.contentEditorQuery.isFetching).toBe(false);
  });

  it("never renders the old value between a confirm and the cache update", async () => {
    serveRows(() => rowsFrom(6));
    const rendered: Array<boolean | undefined> = [];
    const { result } = renderQueue({}, (file) => {
      rendered.push(file?.segments.find((row) => row.externalStringId === "s-1")?.isLocked);
    });
    await loadTwoPages(result);

    let handle!: ReturnType<typeof result.current.queueSync.beginRowMutation>;
    act(() => {
      handle = result.current.queueSync.beginRowMutation({
        kind: "set_locked",
        segmentIds: ["s-1"],
        isLocked: true,
      });
    });
    const lockedAt = rendered.length - 1;
    expect(rendered[lockedAt]).toBe(true);

    act(() => handle.confirm());
    await waitFor(() => expect(result.current.queueSync.pending.size).toBe(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));

    // Every render from the moment the lock showed still shows it.
    expect(rendered.slice(lockedAt)).not.toContain(undefined);
    expect(rendered.at(-1)).toBe(true);
  });

  it("keeps a translated row in an untranslated list and loads the next page without a gap", async () => {
    const translated = new Set<string>();
    serveRows(() => rowsFrom(8).filter((row) => !translated.has(row.externalStringId)));
    const { result } = renderQueue({ initialQueueFilter: "untranslated" });
    await loadTwoPages(result);

    // The reader translates s-1: the server drops it from the list, the editor keeps it in place.
    translated.add("s-1");
    act(() => result.current.queueSync.noteRowsChanged(["s-1"]));
    expect(ids(result)).toEqual(["s-0", "s-1", "s-2", "s-3"]);

    act(() => {
      result.current.loadNextPage();
    });
    await waitFor(() => expect(ids(result)).toHaveLength(6));
    // Asked for at 4, read from 3: the server's s-4 now sits at offset 3.
    expect(fetchQueuePage).toHaveBeenCalledWith(expect.objectContaining({ offset: 3 }));
    expect(ids(result)).toEqual(["s-0", "s-1", "s-2", "s-3", "s-4", "s-5"]);
  });

  it("never reads a page again for a save in a list whose rows cannot move", async () => {
    serveRows(() => rowsFrom(6));
    const { result } = renderQueue();
    await loadTwoPages(result);
    await act(async () => {
      result.current.queueSync.noteRowsChanged(["s-1"]);
      await result.current.queueSync.refreshAfterUnknownChanges();
    });
    expect(fetchQueuePage).not.toHaveBeenCalled();
  });

  describe("grouped", () => {
    it("reads only the page holding a row whose group summary only the server knows", async () => {
      const summaries: Record<string, string> = { "s-2": "pending" };
      serveRows(() =>
        rowsFrom(6).map((row) =>
          summaries[row.externalStringId]
            ? { ...row, groupStatus: summaries[row.externalStringId] }
            : row,
        ),
      );
      const { result } = renderQueue({ grouped: true });
      await loadTwoPages(result);
      const firstPageRow = shownRow(result, "s-0");

      summaries["s-2"] = "needs_review";
      await act(() => result.current.queueSync.refreshRows(["s-2"]));

      await waitFor(() => expect(shownRow(result, "s-2")?.groupStatus).toBe("needs_review"));
      expect(fetchQueuePage).toHaveBeenCalledTimes(1);
      expect(fetchQueuePage).toHaveBeenCalledWith(expect.objectContaining({ offset: 2 }));
      expect(shownRow(result, "s-0")).toBe(firstPageRow);
    });

    it("shows a settled group at once and keeps the server's answer", async () => {
      serveRows(() => [
        { externalStringId: "s-0", groupStatus: "pending" },
        ...rowsFrom(4).slice(1),
      ]);
      const { result } = renderQueue({ grouped: true });
      await loadTwoPages(result);

      let handle!: ReturnType<typeof result.current.queueSync.beginRowMutation>;
      act(() => {
        handle = result.current.queueSync.beginRowMutation({
          kind: "settle_group",
          segmentIds: ["s-0"],
          locale: "fr",
          groupStatus: "reviewed",
        });
      });
      expect(shownRow(result, "s-0")?.groupStatus).toBe("reviewed");

      act(() =>
        handle.confirm({
          kind: "settle_group",
          segmentIds: ["s-0"],
          locale: "fr",
          groupStatus: "needs_review",
        }),
      );
      await waitFor(() => expect(shownRow(result, "s-0")?.groupStatus).toBe("needs_review"));
      expect(result.current.queueSync.pending.size).toBe(0);
      expect(fetchQueuePage).not.toHaveBeenCalled();
    });

    it("reads every loaded page after changes it cannot name, such as a replace", async () => {
      serveRows(() => rowsFrom(6));
      const { result } = renderQueue({ grouped: true });
      await loadTwoPages(result);
      await act(() => result.current.queueSync.refreshAfterUnknownChanges());
      expect(
        fetchQueuePage.mock.calls
          .map(([args]) => args.offset)
          .sort((a: number, b: number) => a - b),
      ).toEqual([0, 2]);
      expect(ids(result)).toEqual(["s-0", "s-1", "s-2", "s-3"]);
    });
  });

  it("stops answering other editors' changes once unmounted", async () => {
    serveRows(() => rowsFrom(6));
    const { result, unmount, queryClient } = renderQueue({ grouped: true });
    await loadTwoPages(result);
    unmount();
    await syncContentEditorQueuesAfterChange(queryClient, {
      organizationSlug: baseInput.organizationSlug,
      projectId: baseInput.projectId,
    });
    expect(fetchQueuePage).not.toHaveBeenCalled();
  });
});

describe("useContentEditorSegmentQuery when the list cannot be read again", () => {
  afterEach(() => {
    harmoniaReads.current = null;
  });

  const page = {
    segments: [{ externalStringId: "a" }],
    pagination: { hasMore: true, offset: 0, returnedCount: 1 },
  };
  const failure = (status: number | null) =>
    new GoSvcClientError({ code: "failed", message: "Failed", status });

  function renderLoaded(live: boolean) {
    harmoniaReads.current = live
      ? {
          owner: { userId: "user", organizationId: "org" },
          subscribe: () => () => {},
          openItem: () => ({ setEditing: () => {}, close: () => {} }),
          subscribeToStatus: () => () => {},
          subscribeToQueries: () => () => {},
          subscribeToLanguage: () => () => {},
          subscribeToList: () => () => {},
          canEditQueries: () => false,
          editQueries: async () => "",
          setFocus: () => {},
          userName: "Me",
          edit: () => Promise.reject(new Error("Not stored")),
          dismiss: () => Promise.resolve(),
          watchEdits: () => () => {},
          wake: () => {},
          onSettled: () => () => {},
        }
      : null;
    const queue = vi.fn().mockResolvedValueOnce({ contentEditorQueue: page });
    const goSvcClient = { cat: { queue } } as unknown as GoSvcClient;
    const props = {
      ...baseInput,
      enabled: true,
      goSvcClient,
      projectSource: "native" as never,
    };
    const { result } = renderHook(() => useContentEditorSegmentQuery(props), {
      wrapper: ContentEditorTestProviders,
    });
    return { queue, result };
  }

  it.each([
    { live: true, status: null, keeps: true },
    { live: true, status: 503, keeps: true },
    { live: true, status: 401, keeps: false },
    { live: true, status: 403, keeps: false },
    { live: true, status: 404, keeps: false },
    { live: false, status: 503, keeps: false },
  ])("live $live, status $status: keeps the rows $keeps", async ({ live, status, keeps }) => {
    const { queue, result } = renderLoaded(live);
    await waitFor(() => expect(result.current.contentEditorQuery.isSuccess).toBe(true));
    queue.mockRejectedValue(failure(status));
    await act(async () => {
      await result.current.contentEditorQuery.refetch();
    });
    await waitFor(() => expect(result.current.contentEditorQuery.isError).toBe(true));
    expect(result.current.keepsRows).toBe(keeps);
    expect(result.current.contentEditorFile?.segments).toHaveLength(1);
  });

  it("asks for the list again by itself, and shows it when the server answers", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { queue, result } = renderLoaded(true);
      await waitFor(() => expect(result.current.contentEditorQuery.isSuccess).toBe(true));
      queue.mockRejectedValueOnce(failure(503));
      await act(async () => {
        await result.current.contentEditorQuery.refetch();
      });
      await waitFor(() => expect(result.current.keepsRows).toBe(true));
      queue.mockResolvedValue({ contentEditorQueue: page });
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      await waitFor(() => expect(result.current.contentEditorQuery.isSuccess).toBe(true));
      expect(result.current.keepsRows).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not ask for a failed next page again until the list is read", async () => {
    const { queue, result } = renderLoaded(true);
    await waitFor(() => expect(result.current.contentEditorQuery.isSuccess).toBe(true));
    queue.mockRejectedValue(failure(503));
    act(() => {
      expect(result.current.loadNextPage()).toBe(true);
    });
    await waitFor(() => expect(result.current.contentEditorQuery.isError).toBe(true));
    expect(result.current.keepsRows).toBe(true);
    expect(result.current.loadNextPage()).toBe(false);
    queue.mockResolvedValue({ contentEditorQueue: page });
    await act(async () => {
      await result.current.contentEditorQuery.refetch();
    });
    await waitFor(() => expect(result.current.keepsRows).toBe(false));
    act(() => {
      expect(result.current.loadNextPage()).toBe(true);
    });
  });
});
