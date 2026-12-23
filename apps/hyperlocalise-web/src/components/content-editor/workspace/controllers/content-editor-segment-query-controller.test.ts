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
import { QueryClient } from "@tanstack/react-query";
import { action, makeAutoObservable, observableShallow, runInAction } from "mobx";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ContentEditorSegmentQueryController,
  type ContentEditorSegmentQueryPorts,
  type ContentEditorSegmentQueryWorkspace,
} from "./content-editor-segment-query-controller";

const SEGMENT_IDS = ["seg-01", "seg-02", "seg-03", "seg-04", "seg-05"];

type Target = { text: string };

function createWorkspace() {
  const state = makeAutoObservable(
    {
      selectedSegmentId: "",
      showsFileViewFields: false,
      showsGrid: false,
      showsMultilingual: false,
      layout: { visibleViews: ["editor"] },
      ui: { loadSideBySideSegmentIds: [] as string[] },
      drafts: new Map<string, { targetText: string }>(),
      fileScopeGeneration: 0,
      targets: new Map<string, unknown>(),
      comments: new Map<string, unknown>(),
      targetLoading: new Set<string>(),
      commentsLoading: new Set<string>(),
      failed: new Set<string>(),
      queueLoading: [] as readonly string[],
    },
    // Keep applied results as given, like the real stores do.
    { targets: observableShallow, comments: observableShallow },
  );
  const select = action((segmentId: string) => {
    state.selectedSegmentId = segmentId;
  });
  const writes = { count: 0 };
  const workspace = {
    queue: {
      get selectedSegmentId() {
        return state.selectedSegmentId;
      },
      segments: SEGMENT_IDS.map((id) => ({ id })),
    },
    segments: {
      get drafts() {
        return state.drafts;
      },
    },
    get showsFileViewFields() {
      return state.showsFileViewFields;
    },
    get showsGrid() {
      return state.showsGrid;
    },
    get showsMultilingual() {
      return state.showsMultilingual;
    },
    get layout() {
      return state.layout;
    },
    get ui() {
      return state.ui;
    },
    get fileScopeGeneration() {
      return state.fileScopeGeneration;
    },
    findSegmentIdByKeyOrId: (segmentId: string) => segmentId,
    applySegmentTarget: action((segmentId: string, target: unknown) => {
      writes.count += 1;
      state.targets.set(segmentId, target);
    }),
    applySegmentComments: action((segmentId: string, comments: unknown) => {
      state.comments.set(segmentId, comments);
    }),
    setSegmentTargetLoading: action((loading: boolean, segmentId: string) => {
      if (loading) state.targetLoading.add(segmentId);
      else state.targetLoading.delete(segmentId);
    }),
    setCommentsLoading: action((loading: boolean, segmentId: string) => {
      if (loading) state.commentsLoading.add(segmentId);
      else state.commentsLoading.delete(segmentId);
    }),
    clearSegmentTargetLoadFailed: action((segmentId: string) => {
      state.failed.delete(segmentId);
    }),
    markSegmentTargetLoadFailed: action((segmentId: string) => {
      state.failed.add(segmentId);
    }),
    setQueueTargetLoadingSegmentIds: action((segmentIds: readonly string[]) => {
      state.queueLoading = segmentIds;
    }),
  } as unknown as ContentEditorSegmentQueryWorkspace;

  return { workspace, state, select, writes };
}

function targetKey(segmentId: string) {
  return ["target", segmentId] as const;
}

function commentsKey(segmentId: string) {
  return ["comments", segmentId] as const;
}

function createPorts(
  queryClient: QueryClient,
  fetchTarget: (segmentId: string) => Promise<Target | null>,
  overrides: Partial<ContentEditorSegmentQueryPorts> = {},
): ContentEditorSegmentQueryPorts {
  return {
    queryClient,
    enabled: true,
    adjacentSegmentIds: (selectedSegmentId) => {
      const index = SEGMENT_IDS.indexOf(selectedSegmentId);
      return index < 0 ? [] : SEGMENT_IDS.slice(Math.max(0, index - 1), index + 3);
    },
    targetQuery: (segmentId, options) => ({
      queryKey: targetKey(segmentId),
      enabled: options.enabled,
      staleTime: Infinity,
      retry: false,
      queryFn: () => fetchTarget(segmentId) as never,
    }),
    commentsQuery: (segmentId, options) => ({
      queryKey: commentsKey(segmentId),
      enabled: options.enabled,
      staleTime: Infinity,
      retry: false,
      queryFn: async () => [],
    }),
    ...overrides,
  };
}

const clients: QueryClient[] = [];

function createQueryClient() {
  const queryClient = new QueryClient();
  clients.push(queryClient);
  return queryClient;
}

afterEach(() => {
  for (const client of clients.splice(0)) {
    client.clear();
  }
});

describe("ContentEditorSegmentQueryController", () => {
  it("applies a cached target and comments in the same update as the selection", () => {
    const queryClient = createQueryClient();
    const target = { text: "Bonjour" };
    const comments = [{ id: "comment-1" }];
    queryClient.setQueryData(targetKey("seg-02"), target);
    queryClient.setQueryData(commentsKey("seg-02"), comments);
    const { workspace, state, select } = createWorkspace();
    const controller = new ContentEditorSegmentQueryController(workspace);
    controller.start();
    controller.configure(createPorts(queryClient, async () => null));

    select("seg-02");

    // No render or microtask in between: the reaction applied both before returning.
    expect(state.targets.get("seg-02")).toBe(target);
    expect(state.comments.get("seg-02")).toBe(comments);
    expect(state.targetLoading.has("seg-02")).toBe(false);
    controller.dispose();
  });

  it("marks the selected target loading while it fetches, then applies it", async () => {
    const queryClient = createQueryClient();
    let resolve!: (target: Target) => void;
    const pending = new Promise<Target>((settle) => {
      resolve = settle;
    });
    const { workspace, state, select } = createWorkspace();
    const controller = new ContentEditorSegmentQueryController(workspace);
    controller.start();
    controller.configure(
      createPorts(queryClient, (segmentId) =>
        segmentId === "seg-01" ? pending : Promise.resolve(null),
      ),
    );

    select("seg-01");
    expect(state.targetLoading.has("seg-01")).toBe(true);

    resolve({ text: "Hola" });
    await vi.waitFor(() => expect(state.targets.get("seg-01")).toEqual({ text: "Hola" }));
    expect(state.targetLoading.has("seg-01")).toBe(false);
    controller.dispose();
  });

  it("does not show the skeleton for a string the user is already typing in", () => {
    const queryClient = createQueryClient();
    const { workspace, state, select } = createWorkspace();
    state.drafts.set("seg-01", { targetText: "Draft" });
    const controller = new ContentEditorSegmentQueryController(workspace);
    controller.start();
    controller.configure(createPorts(queryClient, () => new Promise(() => {})));

    select("seg-01");

    expect(state.targetLoading.has("seg-01")).toBe(false);
    controller.dispose();
  });

  it("marks a target that failed to load", async () => {
    const queryClient = createQueryClient();
    const { workspace, state, select } = createWorkspace();
    const controller = new ContentEditorSegmentQueryController(workspace);
    controller.start();
    controller.configure(
      createPorts(queryClient, (segmentId) =>
        segmentId === "seg-03" ? Promise.reject(new Error("boom")) : Promise.resolve(null),
      ),
    );

    select("seg-03");

    await vi.waitFor(() => expect(state.failed.has("seg-03")).toBe(true));
    expect(state.targetLoading.has("seg-03")).toBe(false);
    controller.dispose();
  });

  it("loads the neighbours' targets and reports which are in flight", async () => {
    const queryClient = createQueryClient();
    const fetchTarget = vi.fn(async (segmentId: string) => ({ text: segmentId }));
    const { workspace, state, select } = createWorkspace();
    const controller = new ContentEditorSegmentQueryController(workspace);
    controller.start();
    controller.configure(createPorts(queryClient, fetchTarget));

    select("seg-02");
    expect([...state.queueLoading].sort()).toEqual(["seg-01", "seg-02", "seg-03", "seg-04"]);

    await vi.waitFor(() => expect(state.queueLoading).toEqual([]));
    for (const segmentId of ["seg-01", "seg-02", "seg-03", "seg-04"]) {
      expect(state.targets.get(segmentId)).toEqual({ text: segmentId });
    }
    // The selected row's query is shared with the neighbours': one request each.
    expect(fetchTarget).toHaveBeenCalledTimes(4);
    controller.dispose();
  });

  it("loads every string's target while File view has a field for each", async () => {
    const queryClient = createQueryClient();
    const { workspace, state, select } = createWorkspace();
    const controller = new ContentEditorSegmentQueryController(workspace);
    controller.start();
    controller.configure(createPorts(queryClient, async (segmentId) => ({ text: segmentId })));

    select("seg-01");
    await vi.waitFor(() => expect(state.queueLoading).toEqual([]));
    expect(state.targets.has("seg-05")).toBe(false);

    runInAction(() => {
      state.showsFileViewFields = true;
    });
    await vi.waitFor(() => expect([...state.targets.keys()].sort()).toEqual(SEGMENT_IDS));
    controller.dispose();
  });

  it("does not apply the same result twice when unrelated state changes", () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(targetKey("seg-02"), { text: "Cached" });
    const { workspace, state, select, writes } = createWorkspace();
    const controller = new ContentEditorSegmentQueryController(workspace);
    controller.start();
    controller.configure(createPorts(queryClient, () => new Promise(() => {})));
    select("seg-02");
    const writesAfterSelect = writes.count;

    // New ports with the same queries, as a new queue page brings.
    controller.configure(createPorts(queryClient, () => new Promise(() => {})));

    expect(writes.count).toBe(writesAfterSelect);
    expect(state.targets.get("seg-02")).toEqual({ text: "Cached" });
    controller.dispose();
  });

  it("skips the per-string queries while only the all-languages grid is on screen", () => {
    const queryClient = createQueryClient();
    const fetchTarget = vi.fn(async () => null);
    const { workspace, state, select } = createWorkspace();
    state.showsMultilingual = true;
    state.layout = { visibleViews: ["multilingual"] };
    const controller = new ContentEditorSegmentQueryController(workspace);
    controller.start();
    controller.configure(createPorts(queryClient, fetchTarget));

    select("seg-02");

    expect(fetchTarget).not.toHaveBeenCalled();
    expect(state.targetLoading.size).toBe(0);
    expect(state.queueLoading).toEqual([]);
    controller.dispose();
  });

  it("stops observing the query cache on dispose", () => {
    const queryClient = createQueryClient();
    const { workspace, select } = createWorkspace();
    const controller = new ContentEditorSegmentQueryController(workspace);
    controller.start();
    controller.configure(createPorts(queryClient, () => new Promise(() => {})));
    select("seg-02");
    const observerCount = () =>
      queryClient
        .getQueryCache()
        .getAll()
        .reduce((total, query) => total + query.getObserversCount(), 0);
    expect(observerCount()).toBeGreaterThan(0);

    controller.dispose();

    expect(observerCount()).toBe(0);
  });
});
