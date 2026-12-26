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
import { InfiniteQueryObserver, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { mergeContentEditorQueuePages } from "@/components/content-editor/queue/merge-content-editor-queue-pages";

import type {
  ProjectFileContentEditorQueuePage,
  ProjectFileContentEditorQueuePageParam,
} from "../project-file-content-editor-api";
import type { ContentEditorQueueData } from "./content-editor-queue-cache";
import {
  ContentEditorQueueSync,
  QUEUE_REFRESH_CONCURRENCY,
  dropInactiveContentEditorQueues,
  registerContentEditorQueueSync,
  syncContentEditorQueuesAfterChange,
  writeRowMutationToCachedQueues,
  type ContentEditorQueueSyncPorts,
} from "./content-editor-queue-sync";
import {
  QUEUE_TEST_PAGE_SIZE,
  queueTestData,
  queueTestPage,
  queueTestRows,
  queueTestServer,
} from "./content-editor-queue-sync.fixture";
import type { ContentEditorQueueRow } from "./content-editor-row-mutation";

const scope = { organizationSlug: "acme", projectId: "proj_1" };
const openKey = ["project-file-content-editor-queue", "acme", "proj_1", "en.json", "fr", "open"];
const otherListKey = [
  "project-file-content-editor-queue",
  "acme",
  "proj_1",
  "en.json",
  "fr",
  "other",
];
const otherProjectKey = ["project-file-content-editor-queue", "acme", "proj_2", "en.json", "fr"];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/** Keeps a list alive the way the open editor's query does. */
function observe(queryClient: QueryClient, queryKey: readonly unknown[]) {
  return new QueryObserver(queryClient, { queryKey, enabled: false }).subscribe(() => undefined);
}

function setup(options?: {
  pages?: ProjectFileContentEditorQueuePage[];
  rowsCanMove?: boolean;
  grouped?: boolean;
  fetchPage?: ContentEditorQueueSyncPorts["fetchPage"];
  now?: () => number;
}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const data = queueTestData(
    options?.pages ?? [
      queueTestPage(queueTestRows(0, 3), 0),
      queueTestPage(queueTestRows(3, 6), 3),
    ],
  );
  queryClient.setQueryData(openKey, data);
  const fetchPage = vi.fn(
    options?.fetchPage ??
      (async (param: ProjectFileContentEditorQueuePageParam) =>
        queueTestServer(() => queueTestRows(0, 30))(param)),
  );
  const sync = new ContentEditorQueueSync(queryClient, options?.now);
  sync.configure({
    scope,
    queryKey: openKey,
    fetchPage,
    rowsCanMove: options?.rowsCanMove ?? false,
    grouped: options?.grouped ?? false,
  });
  const read = () => queryClient.getQueryData<ContentEditorQueueData>(openKey)!;
  const row = (id: string) =>
    read()
      .pages.flatMap((page) => page.segments)
      .find((segment) => segment.externalStringId === id);
  return { queryClient, sync, fetchPage, data, read, row };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ContentEditorQueueSync row mutations", () => {
  it("shows a mutation as pending without touching the cache", () => {
    const { sync, read, data } = setup();
    sync.beginRowMutation({ kind: "set_hidden", segmentIds: ["s-1"], isHidden: true });
    expect(read()).toBe(data);
    expect(sync.pending.isPending("s-1")).toBe(true);
    expect(sync.pending.applyTo(data.pages[0]!.segments)[1]!.isHidden).toBe(true);
  });

  it("writes a confirmed mutation to every list of the project on screen, drops the others, and stops showing it as pending", () => {
    const { queryClient, sync, row, fetchPage } = setup();
    queryClient.setQueryData(otherListKey, queueTestData([queueTestPage(queueTestRows(1, 2), 0)]));
    queryClient.setQueryData(
      otherProjectKey,
      queueTestData([queueTestPage(queueTestRows(1, 2), 0)]),
    );
    // A single page cached by the old, non-infinite queue key.
    const singlePageKey = ["project-file-content-editor-queue", "acme", "proj_1", "single"];
    queryClient.setQueryData(singlePageKey, queueTestPage(queueTestRows(0, 2), 0));
    // Lists on screen elsewhere, such as another view of the same strings.
    const stopObserving = [observe(queryClient, otherListKey), observe(queryClient, singlePageKey)];
    // A filtered list nothing shows: a filter the row now matches would miss it, so it goes.
    const closedListKey = ["project-file-content-editor-queue", "acme", "proj_1", "closed"];
    queryClient.setQueryData(closedListKey, queueTestData([queueTestPage(queueTestRows(1, 2), 0)]));

    const handle = sync.beginRowMutation({
      kind: "set_hidden",
      segmentIds: ["s-1"],
      isHidden: true,
    });
    handle.confirm();
    expect(queryClient.getQueryData(closedListKey)).toBeUndefined();
    for (const stop of stopObserving) stop();

    expect(row("s-1")!.isHidden).toBe(true);
    expect(
      queryClient.getQueryData<ContentEditorQueueData>(otherListKey)!.pages[0]!.segments[0]!
        .isHidden,
    ).toBe(true);
    expect(
      queryClient.getQueryData<ProjectFileContentEditorQueuePage>(singlePageKey)!.segments[1]!
        .isHidden,
    ).toBe(true);
    expect(
      queryClient.getQueryData<ContentEditorQueueData>(otherProjectKey)!.pages[0]!.segments[0]!
        .isHidden,
    ).toBeUndefined();
    expect(sync.pending.size).toBe(0);
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("writes the mutation the server's answer implies when it differs from the one shown", () => {
    const { sync, row } = setup({
      pages: [
        queueTestPage(
          queueTestRows(0, 2, { "s-0": { occurrenceCount: 2, groupStatus: "pending" } }),
          0,
        ),
      ],
    });
    const handle = sync.beginRowMutation({
      kind: "settle_group",
      segmentIds: ["s-0"],
      locale: "fr",
      groupStatus: "reviewed",
    });
    handle.confirm({
      kind: "settle_group",
      segmentIds: ["s-0"],
      locale: "fr",
      groupStatus: "needs_review",
    });
    expect(row("s-0")!.groupStatus).toBe("needs_review");
  });

  it("drops a refused mutation and leaves the cache as it was", () => {
    const { sync, read, data } = setup();
    const handle = sync.beginRowMutation({
      kind: "set_locked",
      segmentIds: ["s-2"],
      isLocked: true,
    });
    handle.reject();
    expect(sync.pending.size).toBe(0);
    expect(read()).toBe(data);
  });

  it("settles each mutation once", () => {
    const { sync, row } = setup();
    const handle = sync.beginRowMutation({
      kind: "set_locked",
      segmentIds: ["s-2"],
      isLocked: true,
    });
    handle.confirm();
    handle.reject();
    handle.confirm();
    expect(row("s-2")!.isLocked).toBe(true);

    const refused = sync.beginRowMutation({
      kind: "set_hidden",
      segmentIds: ["s-2"],
      isHidden: true,
    });
    refused.reject();
    refused.confirm();
    expect(row("s-2")!.isHidden).toBeUndefined();
  });

  it("keeps the order of overlapping mutations when the later one lands first", () => {
    const { sync, row, data } = setup();
    const first = sync.beginRowMutation({
      kind: "set_hidden",
      segmentIds: ["s-0"],
      isHidden: true,
    });
    const second = sync.beginRowMutation({
      kind: "set_hidden",
      segmentIds: ["s-0"],
      isHidden: false,
    });
    second.confirm();
    // The first is still shown on top: the reader sees it until it settles.
    expect(sync.pending.applyTo(data.pages[0]!.segments)[0]!.isHidden).toBe(true);
    first.confirm();
    expect(row("s-0")!.isHidden).toBe(true);
    expect(sync.pending.size).toBe(0);
  });

  it("writes nothing once disposed, but still stops showing the mutation", () => {
    const { sync, read, data } = setup();
    const handle = sync.beginRowMutation({
      kind: "set_hidden",
      segmentIds: ["s-0"],
      isHidden: true,
    });
    sync.dispose();
    handle.confirm();
    expect(read()).toBe(data);
    expect(sync.pending.size).toBe(0);
  });

  it("works again after being started following a dispose", () => {
    const { sync, row } = setup();
    sync.dispose();
    sync.start();
    sync.beginRowMutation({ kind: "set_hidden", segmentIds: ["s-0"], isHidden: true }).confirm();
    expect(row("s-0")!.isHidden).toBe(true);
  });

  it("notes the confirmed rows as moved in a list whose rows can move", () => {
    const { sync } = setup({ rowsCanMove: true });
    sync.beginRowMutation({ kind: "set_hidden", segmentIds: ["s-0"], isHidden: true }).confirm();
    expect([...sync.movedRowIds]).toEqual(["s-0"]);
  });
});

describe("ContentEditorQueueSync writes made while a page of the list is read", () => {
  /** Opens the list with an observer whose next page waits for `nextPage`. */
  function openListReadingNextPage(options?: Parameters<typeof setup>[0]) {
    const nextPage = deferred<ProjectFileContentEditorQueuePage>();
    const context = setup(options);
    const observer = new InfiniteQueryObserver(context.queryClient, {
      queryKey: openKey,
      queryFn: ({ pageParam }: { pageParam: ProjectFileContentEditorQueuePageParam }) =>
        pageParam.offset === 6 ? nextPage.promise : Promise.resolve(context.data.pages[0]!),
      initialPageParam: { offset: 0 } as ProjectFileContentEditorQueuePageParam,
      getNextPageParam: (last: ProjectFileContentEditorQueuePage) => ({
        offset: (last.pagination?.offset ?? 0) + QUEUE_TEST_PAGE_SIZE,
      }),
      staleTime: Number.POSITIVE_INFINITY,
    });
    const unsubscribe = observer.subscribe(() => undefined);
    return { ...context, observer, nextPage, unsubscribe };
  }

  it("keeps a confirmed mutation when a page read that started before it lands after it", async () => {
    const { sync, observer, nextPage, row, read, unsubscribe } = openListReadingNextPage();
    const reading = observer.fetchNextPage();

    sync.beginRowMutation({ kind: "set_locked", segmentIds: ["s-0"], isLocked: true }).confirm();
    expect(row("s-0")!.isLocked).toBe(true);
    // Still shown as pending while the read that would undo it is in flight.
    expect(sync.pending.isPending("s-0")).toBe(true);

    nextPage.resolve(queueTestPage(queueTestRows(6, 9), 6));
    await reading;
    await vi.waitFor(() => expect(sync.pending.size).toBe(0));

    expect(read().pages).toHaveLength(3);
    expect(row("s-0")!.isLocked).toBe(true);
    unsubscribe();
  });

  it("applies mutations confirmed during the read again in the order they were confirmed", async () => {
    const { sync, observer, nextPage, row, unsubscribe } = openListReadingNextPage();
    const reading = observer.fetchNextPage();

    sync.beginRowMutation({ kind: "set_hidden", segmentIds: ["s-1"], isHidden: true }).confirm();
    sync.beginRowMutation({ kind: "set_hidden", segmentIds: ["s-1"], isHidden: false }).confirm();
    sync
      .beginRowMutation({ kind: "set_tags", segmentIds: ["s-2"], addTags: ["ui"], removeTags: [] })
      .confirm();

    nextPage.resolve(queueTestPage(queueTestRows(6, 9), 6));
    await reading;
    await vi.waitFor(() => expect(sync.pending.size).toBe(0));

    expect(row("s-1")!.isHidden).toBeFalsy();
    expect(row("s-2")!.tags).toEqual(["ui"]);
    unsubscribe();
  });

  it("shows the mutation the server confirmed while the read is in flight", () => {
    const { sync, observer, data, unsubscribe } = openListReadingNextPage();
    void observer.fetchNextPage();
    sync
      .beginRowMutation({ kind: "set_max_length", segmentIds: ["s-0"], maxLength: 10 })
      .confirm({ kind: "set_max_length", segmentIds: ["s-0"], maxLength: 12 });
    expect(sync.pending.applyTo(data.pages[0]!.segments)[0]!.maxLength).toBe(12);
    unsubscribe();
  });

  it("keeps rows read again by refreshRows when a page read lands after them", async () => {
    const { sync, observer, nextPage, row, unsubscribe } = openListReadingNextPage({
      fetchPage: async (param) =>
        queueTestServer(() => queueTestRows(0, 30, { "s-4": { isLocked: true } }))(param),
    });
    const reading = observer.fetchNextPage();

    await sync.refreshRows(["s-4"]);
    expect(row("s-4")!.isLocked).toBe(true);
    nextPage.resolve(queueTestPage(queueTestRows(6, 9), 6));
    await reading;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(row("s-4")!.isLocked).toBe(true);
    unsubscribe();
  });

  it("stops listening once the list is closed", async () => {
    const { sync, observer, nextPage, unsubscribe } = openListReadingNextPage();
    const reading = observer.fetchNextPage();
    sync.beginRowMutation({ kind: "set_locked", segmentIds: ["s-0"], isLocked: true }).confirm();
    sync.dispose();
    expect(sync.pending.size).toBe(0);
    nextPage.resolve(queueTestPage(queueTestRows(6, 9), 6));
    await reading;
    unsubscribe();
  });
});

describe("writeRowMutationToCachedQueues and dropInactiveContentEditorQueues", () => {
  it("leaves cached values that are not queues alone", () => {
    const queryClient = new QueryClient();
    const key = ["project-file-content-editor-queue", "acme", "proj_1", "odd"];
    queryClient.setQueryData(key, { something: true });
    writeRowMutationToCachedQueues(queryClient, scope, {
      kind: "set_hidden",
      segmentIds: ["s-0"],
      isHidden: true,
    });
    expect(queryClient.getQueryData(key)).toEqual({ something: true });
  });

  it("drops only the project's lists that nothing observes", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(openKey, queueTestData([queueTestPage(queueTestRows(0, 1), 0)]));
    queryClient.setQueryData(otherListKey, queueTestData([queueTestPage(queueTestRows(0, 1), 0)]));
    queryClient.setQueryData(
      otherProjectKey,
      queueTestData([queueTestPage(queueTestRows(0, 1), 0)]),
    );
    const unsubscribe = observe(queryClient, openKey);

    dropInactiveContentEditorQueues(queryClient, scope);

    expect(queryClient.getQueryData(openKey)).toBeDefined();
    expect(queryClient.getQueryData(otherListKey)).toBeUndefined();
    expect(queryClient.getQueryData(otherProjectKey)).toBeDefined();
    unsubscribe();
  });
});

describe("ContentEditorQueueSync paging after rows leave the list", () => {
  it("records changed rows only in a list whose rows can move", () => {
    const fixed = setup({ rowsCanMove: false });
    fixed.sync.noteRowsChanged(["s-1"]);
    expect(fixed.sync.movedRowIds.size).toBe(0);

    const filtered = setup({ rowsCanMove: true });
    filtered.sync.noteRowsChanged(["s-1", "s-1", "s-4"]);
    expect([...filtered.sync.movedRowIds]).toEqual(["s-1", "s-4"]);
  });

  it("marks a filtered list stale once a row changes, without reading it again", () => {
    const fixed = setup({ rowsCanMove: false });
    fixed.sync.noteRowsChanged(["s-1"]);
    expect(fixed.queryClient.getQueryState(openKey)?.isInvalidated).toBe(false);

    const filtered = setup({ rowsCanMove: true });
    filtered.sync.noteRowsChanged(["s-1"]);
    // Shown as it is, but read again when the list is opened later.
    expect(filtered.queryClient.getQueryState(openKey)?.isInvalidated).toBe(true);
    expect(filtered.fetchPage).not.toHaveBeenCalled();
    expect(filtered.read()).toBe(filtered.data);
  });

  it("starts the next page earlier by the loaded rows that may have left", () => {
    const { sync } = setup({ rowsCanMove: true });
    sync.noteRowsChanged(["s-1", "s-4", "not-loaded"]);
    const prepared = sync.prepareFetch(openKey, { offset: 6 });
    // The row the list never loaded cannot shift what is still to come.
    expect(prepared.param).toEqual({ offset: 4 });
    prepared.commit();
    expect([...sync.movedRowIds]).toEqual(["not-loaded"]);
    expect(sync.prepareFetch(openKey, { offset: 9 }).param).toEqual({ offset: 9 });
  });

  it("keeps the moved rows for the next read when a read does not finish", () => {
    const { sync } = setup({ rowsCanMove: true });
    sync.noteRowsChanged(["s-1"]);
    sync.prepareFetch(openKey, { offset: 6 });
    // Cancelled: commit never runs.
    expect(sync.prepareFetch(openKey, { offset: 6 }).param).toEqual({ offset: 5 });
  });

  it("forgets moved rows when the list is read from its start", () => {
    const { sync } = setup({ rowsCanMove: true });
    sync.noteRowsChanged(["s-1"]);
    const prepared = sync.prepareFetch(openKey, { offset: 0 });
    expect(prepared.param).toEqual({ offset: 0 });
    prepared.commit();
    expect(sync.movedRowIds.size).toBe(0);
  });

  it("does not rewind another list's reads or provider-paged reads", () => {
    const { sync } = setup({ rowsCanMove: true });
    sync.noteRowsChanged(["s-1"]);
    expect(sync.prepareFetch(otherListKey, { offset: 6 }).param).toEqual({ offset: 6 });
    const provider = { offset: 6, phraseScanPage: 3 };
    expect(sync.prepareFetch(openKey, provider).param).toBe(provider);
  });

  it("forgets moved rows when another list opens", () => {
    const { sync, fetchPage } = setup({ rowsCanMove: true });
    sync.noteRowsChanged(["s-1"]);
    sync.configure({ scope, queryKey: otherListKey, fetchPage, rowsCanMove: true, grouped: false });
    expect(sync.movedRowIds.size).toBe(0);
  });

  it("keeps moved rows when React sends the same list again", () => {
    const { sync, fetchPage } = setup({ rowsCanMove: true });
    sync.noteRowsChanged(["s-1"]);
    sync.configure({ scope, queryKey: [...openKey], fetchPage, rowsCanMove: true, grouped: false });
    expect([...sync.movedRowIds]).toEqual(["s-1"]);
  });

  it("pages through an untranslated list without skipping rows as the reader translates them", async () => {
    // The server lists untranslated rows only; translating one takes it out of the list.
    const translated = new Set<string>();
    const all = queueTestRows(0, 12);
    const server = queueTestServer(() =>
      all.filter((row) => !translated.has(row.externalStringId)),
    );
    const queryClient = new QueryClient();
    const sync = new ContentEditorQueueSync(queryClient);
    const fetchPage = vi.fn(async (param: ProjectFileContentEditorQueuePageParam) => server(param));
    sync.configure({ scope, queryKey: openKey, fetchPage, rowsCanMove: true, grouped: false });

    const pages: ProjectFileContentEditorQueuePage[] = [];
    const params: ProjectFileContentEditorQueuePageParam[] = [];
    const loadPage = async (param: ProjectFileContentEditorQueuePageParam) => {
      const prepared = sync.prepareFetch(openKey, param);
      const page = await fetchPage(prepared.param);
      prepared.commit();
      pages.push(page);
      params.push(param);
      queryClient.setQueryData(openKey, { pages: [...pages], pageParams: [...params] });
      return page;
    };
    const nextParam = () => {
      const last = pages.at(-1)!.pagination!;
      return { offset: last.offset + last.returnedCount };
    };

    await loadPage({ offset: 0 });
    // The reader translates two rows of the first page.
    for (const id of ["s-0", "s-2"]) {
      translated.add(id);
      sync.noteRowsChanged([id]);
    }
    await loadPage(nextParam());
    // And one of the second page, plus a row that is only saved again and stays untranslated.
    translated.add("s-4");
    sync.noteRowsChanged(["s-4", "s-3"]);
    while (pages.at(-1)!.pagination!.hasMore) {
      await loadPage(nextParam());
    }

    const shown = mergeContentEditorQueuePages(pages)!.segments.map((row) => row.externalStringId);
    // Every row appears once, in file order; translated rows stay where the reader saw them.
    expect(shown).toEqual(all.map((row) => row.externalStringId));
  });
});

describe("ContentEditorQueueSync.refreshRows", () => {
  function serverWith(overrides: Record<string, Partial<ContentEditorQueueRow>>) {
    return async (param: ProjectFileContentEditorQueuePageParam) =>
      queueTestServer(() => queueTestRows(0, 30, overrides))(param);
  }

  it("reads only the pages that hold the rows and updates them in place", async () => {
    const { sync, fetchPage, read, data, row } = setup({
      fetchPage: serverWith({ "s-4": { isLocked: true } }),
    });
    await sync.refreshRows(["s-4"]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith({ offset: 3 });
    expect(row("s-4")!.isLocked).toBe(true);
    expect(read().pages[0]).toBe(data.pages[0]);
    expect(read().pages[1]!.segments[0]).toBe(data.pages[1]!.segments[0]);
  });

  it("reads each page once for calls made together", async () => {
    const { sync, fetchPage } = setup();
    await Promise.all([
      sync.refreshRows(["s-0"]),
      sync.refreshRows(["s-1", "s-4"]),
      sync.refreshRows(["s-5"]),
    ]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage.mock.calls.map(([param]) => param.offset).sort((a, b) => a - b)).toEqual([
      0, 3,
    ]);
  });

  it("reads nothing for rows the list does not hold, or with nothing loaded", async () => {
    const { sync, fetchPage, queryClient } = setup();
    await sync.refreshRows(["missing"]);
    await sync.refreshRows([]);
    queryClient.removeQueries({ queryKey: openKey });
    await sync.refreshRows(["s-0"]);
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("reads a page from where the server really started it", async () => {
    const pages = [queueTestPage(queueTestRows(0, 3), 0), queueTestPage(queueTestRows(2, 5), 2)];
    const { sync, fetchPage, queryClient } = setup({ pages });
    const data = queryClient.getQueryData<ContentEditorQueueData>(openKey)!;
    // Asked for at 3; rewound to 2 because a row left.
    data.pageParams[1] = { offset: 3 };
    await sync.refreshRows(["s-4"]);
    expect(fetchPage).toHaveBeenCalledWith({ offset: 2 });
  });

  it("keeps a row a newer local write owns", async () => {
    const answer = deferred<ProjectFileContentEditorQueuePage>();
    const { sync, row, fetchPage } = setup({ fetchPage: () => answer.promise });
    const refresh = sync.refreshRows(["s-1"]);
    await vi.waitFor(() => expect(fetchPage).toHaveBeenCalled());
    // The page was asked for before this write committed, so it cannot hold it.
    sync.beginRowMutation({ kind: "set_hidden", segmentIds: ["s-1"], isHidden: true }).confirm();
    answer.resolve(queueTestPage(queueTestRows(0, 3, { "s-2": { isLocked: true } }), 0));
    await refresh;
    expect(row("s-1")!.isHidden).toBe(true);
    expect(row("s-2")!.isLocked).toBe(true);
  });

  it("takes the server's row once the local write is older than the read", async () => {
    const { sync, row } = setup({ fetchPage: serverWith({ "s-1": { isLocked: true } }) });
    sync.beginRowMutation({ kind: "set_hidden", segmentIds: ["s-1"], isHidden: true }).confirm();
    await sync.refreshRows(["s-1"]);
    // The server's answer is newer: it wins, whatever it says.
    expect(row("s-1")!.isLocked).toBe(true);
    expect(row("s-1")!.isHidden).toBeUndefined();
  });

  it("ignores an answer for a list that was reset and loaded again", async () => {
    const answer = deferred<ProjectFileContentEditorQueuePage>();
    const { sync, queryClient, row, fetchPage } = setup({ fetchPage: () => answer.promise });
    const refresh = sync.refreshRows(["s-1"]);
    await vi.waitFor(() => expect(fetchPage).toHaveBeenCalled());
    queryClient.removeQueries({ queryKey: openKey, exact: true });
    queryClient.setQueryData(openKey, queueTestData([queueTestPage(queueTestRows(0, 3), 0)]));
    answer.resolve(queueTestPage(queueTestRows(0, 3, { "s-1": { isLocked: true } }), 0));
    await refresh;
    expect(row("s-1")!.isLocked).toBeUndefined();
  });

  it("ignores an answer that lands after another list opened", async () => {
    const answer = deferred<ProjectFileContentEditorQueuePage>();
    const { sync, fetchPage, row } = setup({ fetchPage: () => answer.promise });
    const refresh = sync.refreshRows(["s-1"]);
    await vi.waitFor(() => expect(fetchPage).toHaveBeenCalled());
    sync.configure({
      scope,
      queryKey: otherListKey,
      fetchPage,
      rowsCanMove: false,
      grouped: false,
    });
    answer.resolve(queueTestPage(queueTestRows(0, 3, { "s-1": { isLocked: true } }), 0));
    await refresh;
    expect(row("s-1")!.isLocked).toBeUndefined();
  });

  it("leaves the rows as they were when a read fails", async () => {
    const { sync, read, data } = setup({
      fetchPage: async () => {
        throw new Error("offline");
      },
    });
    await expect(sync.refreshRows(["s-1"])).resolves.toBeUndefined();
    expect(read()).toBe(data);
  });

  it("updates a grouped row's summary from the server after a variant save", async () => {
    const grouped = {
      occurrenceCount: 3,
      groupStatus: "pending" as const,
      divergentLocales: ["fr"],
    };
    const { sync, row } = setup({
      grouped: true,
      pages: [queueTestPage(queueTestRows(0, 3, { "s-1": grouped }), 0)],
      fetchPage: serverWith({
        "s-1": { occurrenceCount: 3, groupStatus: "needs_review", divergentLocales: ["fr"] },
      }),
    });
    await sync.refreshRows(["s-1"]);
    expect(row("s-1")!.groupStatus).toBe("needs_review");
    expect(row("s-1")!.divergentLocales).toEqual(["fr"]);
  });
});

describe("ContentEditorQueueSync.refreshAfterUnknownChanges", () => {
  function manyPages(count: number) {
    return Array.from({ length: count }, (_, index) =>
      queueTestPage(
        queueTestRows(index * QUEUE_TEST_PAGE_SIZE, (index + 1) * QUEUE_TEST_PAGE_SIZE),
        index * QUEUE_TEST_PAGE_SIZE,
      ),
    );
  }

  it("reads nothing for a list whose rows cannot depend on the change", async () => {
    const { sync, fetchPage } = setup({ rowsCanMove: false, grouped: false });
    await sync.refreshAfterUnknownChanges();
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("reads every loaded page of a grouped list, a few at a time", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const { sync, fetchPage } = setup({
      grouped: true,
      pages: manyPages(7),
      fetchPage: async (param) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 0));
        inFlight -= 1;
        return queueTestServer(() => queueTestRows(0, 30))(param);
      },
    });
    await sync.refreshAfterUnknownChanges();
    expect(fetchPage).toHaveBeenCalledTimes(7);
    expect(maxInFlight).toBe(QUEUE_REFRESH_CONCURRENCY);
  });

  it("reads once more after a read already running, and skips one within the throttle", async () => {
    let now = 1_000;
    const { sync, fetchPage } = setup({ grouped: true, now: () => now });
    // The running read may predate the change the later calls are for; those share one read.
    await Promise.all([
      sync.refreshAfterUnknownChanges(),
      sync.refreshAfterUnknownChanges(),
      sync.refreshAfterUnknownChanges(),
    ]);
    expect(fetchPage).toHaveBeenCalledTimes(4);

    // A throttled call shares the running read.
    now += 15_000;
    const running = sync.refreshAfterUnknownChanges();
    await Promise.all([running, sync.refreshAfterUnknownChanges({ throttleMs: 15_000 })]);
    expect(fetchPage).toHaveBeenCalledTimes(6);

    now += 5_000;
    await sync.refreshAfterUnknownChanges({ throttleMs: 15_000 });
    expect(fetchPage).toHaveBeenCalledTimes(6);

    now += 15_000;
    await sync.refreshAfterUnknownChanges({ throttleMs: 15_000 });
    expect(fetchPage).toHaveBeenCalledTimes(8);

    // Without a throttle, it always reads.
    await sync.refreshAfterUnknownChanges();
    expect(fetchPage).toHaveBeenCalledTimes(10);
  });

  it("works out exactly which rows left a filtered list", async () => {
    // A job translated s-1 and s-4; the server's untranslated list no longer has them.
    const remaining = queueTestRows(0, 30).filter(
      (row) => row.externalStringId !== "s-1" && row.externalStringId !== "s-4",
    );
    const { sync, row } = setup({
      rowsCanMove: true,
      fetchPage: async (param) => queueTestServer(() => remaining)(param),
    });
    // A guess made earlier is replaced by what the read shows.
    sync.noteRowsChanged(["s-0"]);
    await sync.refreshAfterUnknownChanges();
    expect([...sync.movedRowIds].sort()).toEqual(["s-1", "s-4"]);
    // Rows stay where the reader saw them.
    expect(row("s-1")).toBeDefined();
    expect(sync.prepareFetch(openKey, { offset: 6 }).param).toEqual({ offset: 4 });
  });

  it("keeps earlier guesses when a page could not be read", async () => {
    const { sync } = setup({
      rowsCanMove: true,
      fetchPage: async (param) => {
        if (param.offset === 3) throw new Error("offline");
        return queueTestServer(() => queueTestRows(0, 30))(param);
      },
    });
    sync.noteRowsChanged(["s-0"]);
    await sync.refreshAfterUnknownChanges();
    expect([...sync.movedRowIds]).toEqual(["s-0"]);
  });

  it("does not track moved rows for a grouped list whose rows cannot move", async () => {
    const { sync } = setup({
      grouped: true,
      fetchPage: async (param) => queueTestServer(() => queueTestRows(1, 30))(param),
    });
    await sync.refreshAfterUnknownChanges();
    expect(sync.movedRowIds.size).toBe(0);
  });

  it("updates every grouped row's summary in place", async () => {
    const pages = [
      queueTestPage(
        queueTestRows(0, 3, {
          "s-0": { occurrenceCount: 2, groupStatus: "pending" },
          "s-2": { occurrenceCount: 4, groupStatus: "needs_review" },
        }),
        0,
      ),
    ];
    const { sync, row, read } = setup({
      grouped: true,
      pages,
      fetchPage: async (param) =>
        queueTestServer(() =>
          queueTestRows(0, 30, {
            "s-0": { occurrenceCount: 2, groupStatus: "reviewed" },
            "s-2": { occurrenceCount: 4, groupStatus: "needs_review" },
          }),
        )(param),
    });
    await sync.refreshAfterUnknownChanges();
    expect(row("s-0")!.groupStatus).toBe("reviewed");
    expect(read().pages[0]!.segments[2]).toBe(pages[0]!.segments[2]);
  });
});

describe("syncContentEditorQueuesAfterChange", () => {
  it("updates open lists of the project and drops the ones nothing shows", async () => {
    const grouped = setup({ grouped: true });
    const unregister = registerContentEditorQueueSync(grouped.queryClient, grouped.sync);
    const unobserve = observe(grouped.queryClient, openKey);
    grouped.queryClient.setQueryData(
      otherListKey,
      queueTestData([queueTestPage(queueTestRows(0, 1), 0)]),
    );

    await syncContentEditorQueuesAfterChange(grouped.queryClient, scope, { segmentIds: ["s-4"] });

    expect(grouped.fetchPage).toHaveBeenCalledTimes(1);
    expect(grouped.fetchPage).toHaveBeenCalledWith({ offset: 3 });
    expect(grouped.queryClient.getQueryData(otherListKey)).toBeUndefined();
    expect(grouped.queryClient.getQueryData(openKey)).toBeDefined();
    unobserve();
    unregister();
  });

  it("only notes named rows in a list that is not grouped", async () => {
    const filtered = setup({ rowsCanMove: true });
    const unregister = registerContentEditorQueueSync(filtered.queryClient, filtered.sync);
    await syncContentEditorQueuesAfterChange(filtered.queryClient, scope, { segmentIds: ["s-4"] });
    expect(filtered.fetchPage).not.toHaveBeenCalled();
    expect([...filtered.sync.movedRowIds]).toEqual(["s-4"]);
    unregister();
  });

  it("reads loaded pages for unnamed changes, with the throttle given", async () => {
    let now = 0;
    const filtered = setup({ rowsCanMove: true, now: () => now });
    const unregister = registerContentEditorQueueSync(filtered.queryClient, filtered.sync);
    const unobserve = observe(filtered.queryClient, openKey);
    await syncContentEditorQueuesAfterChange(filtered.queryClient, scope, { throttleMs: 15_000 });
    expect(filtered.fetchPage).toHaveBeenCalledTimes(2);
    now = 1_000;
    await syncContentEditorQueuesAfterChange(filtered.queryClient, scope, { throttleMs: 15_000 });
    expect(filtered.fetchPage).toHaveBeenCalledTimes(2);
    unobserve();
    unregister();
  });

  it("leaves other projects' lists and unregistered syncs alone", async () => {
    const other = setup({ grouped: true });
    other.sync.configure({
      scope: { organizationSlug: "acme", projectId: "proj_2" },
      queryKey: openKey,
      fetchPage: other.fetchPage,
      rowsCanMove: false,
      grouped: true,
    });
    const unregister = registerContentEditorQueueSync(other.queryClient, other.sync);
    await syncContentEditorQueuesAfterChange(other.queryClient, scope);
    expect(other.fetchPage).not.toHaveBeenCalled();
    unregister();

    const unregistered = setup({ grouped: true });
    await syncContentEditorQueuesAfterChange(unregistered.queryClient, scope);
    expect(unregistered.fetchPage).not.toHaveBeenCalled();
  });
});
