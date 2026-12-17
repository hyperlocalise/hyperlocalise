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
import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query";

import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import type {
  ProjectFileContentEditorQueuePage,
  ProjectFileContentEditorQueuePageParam,
} from "../project-file-content-editor-api";
import { ContentEditorPendingRowMutations } from "./content-editor-pending-row-mutations";
import {
  applyRowMutationsToQueueData,
  loadedQueueRowIds,
  mergeRefreshedQueuePage,
  queuePagesHoldingRows,
  refreshPageParam,
  rewoundPageParam,
  type ContentEditorQueueData,
} from "./content-editor-queue-cache";
import {
  applyRowMutationsToRows,
  type ContentEditorRowMutation,
} from "./content-editor-row-mutation";

/** Queue pages read at once when several loaded pages are read again. */
export const QUEUE_REFRESH_CONCURRENCY = 4;

export const CONTENT_EDITOR_QUEUE_QUERY_ROOT = "project-file-content-editor-queue";

export type ContentEditorQueueSyncScope = {
  organizationSlug: string;
  projectId: string;
};

export type ContentEditorQueueSyncPorts = {
  scope: ContentEditorQueueSyncScope;
  /** The open list's query key. */
  queryKey: QueryKey;
  /** Reads one page of the open list. */
  fetchPage: (
    param: ProjectFileContentEditorQueuePageParam,
    signal?: AbortSignal,
  ) => Promise<ProjectFileContentEditorQueuePage>;
  /**
   * The open list's filter, sort, search or advanced filter decides which rows it holds or where,
   * so a row that changes may belong somewhere else in it, or not at all.
   */
  rowsCanMove: boolean;
  /** Grouped rows summarise their occurrences' translations, which saves change. */
  grouped: boolean;
};

export type ContentEditorPendingRowMutationHandle = {
  /**
   * The server accepted the change: write it to the cached lists and stop showing it as pending.
   * Pass the mutation the server's answer implies when it differs from the one shown.
   */
  confirm: (confirmed?: ContentEditorRowMutation) => void;
  /** The server refused the change: stop showing it. */
  reject: () => void;
};

/** What mutation code needs from the open queue. Tests pass a fake. */
export interface ContentEditorQueueRowSync {
  /** Shows a row change at once and returns how to settle it when the server answers. */
  beginRowMutation(mutation: ContentEditorRowMutation): ContentEditorPendingRowMutationHandle;
  /** Records rows that changed in a way the list's filter or sort may depend on. */
  noteRowsChanged(segmentIds: readonly string[]): void;
  /** Reads again only the loaded pages that hold these rows, and updates the rows in place. */
  refreshRows(segmentIds: readonly string[]): Promise<void>;
  /**
   * After changes to rows the editor cannot name (a replace, an import, a job): reads every loaded
   * page again when the list's rows can depend on them, and updates the rows in place.
   */
  refreshAfterUnknownChanges(options?: { throttleMs?: number }): Promise<void>;
  /** Drops cached lists nothing shows, so they load fresh, one page, when opened again. */
  dropInactiveLists(): void;
}

function isQueueData(value: unknown): value is ContentEditorQueueData {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as { pages?: unknown }).pages) &&
    Array.isArray((value as { pageParams?: unknown }).pageParams)
  );
}

function isQueuePage(value: unknown): value is ProjectFileContentEditorQueuePage {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as { segments?: unknown }).segments)
  );
}

export function contentEditorQueueScopeKey(scope: ContentEditorQueueSyncScope) {
  return [CONTENT_EDITOR_QUEUE_QUERY_ROOT, scope.organizationSlug, scope.projectId] as const;
}

/** Writes a mutation to every cached queue of the project: infinite lists and single pages. */
export function writeRowMutationToCachedQueues(
  queryClient: QueryClient,
  scope: ContentEditorQueueSyncScope,
  mutation: ContentEditorRowMutation,
) {
  queryClient.setQueriesData<unknown>(
    { queryKey: contentEditorQueueScopeKey(scope) },
    (data: unknown) => {
      if (isQueueData(data)) {
        return applyRowMutationsToQueueData(data, [mutation]);
      }
      if (isQueuePage(data)) {
        const segments = applyRowMutationsToRows(data.segments, [mutation]);
        return segments === data.segments ? data : { ...data, segments: [...segments] };
      }
      return data;
    },
  );
}

/** Removes the project's cached queues that nothing on screen reads. */
export function dropInactiveContentEditorQueues(
  queryClient: QueryClient,
  scope: ContentEditorQueueSyncScope,
) {
  for (const query of queryClient
    .getQueryCache()
    .findAll({ queryKey: contentEditorQueueScopeKey(scope) })) {
    if (query.getObserversCount() === 0) {
      queryClient.removeQueries({ queryKey: query.queryKey, exact: true });
    }
  }
}

/**
 * Keeps the open queue in step with edits without reading the whole list again.
 *
 * - Edits are shown at once through {@link pending} and written to the cache when the server
 *   accepts them. Nothing is refetched for them.
 * - Rows whose server-made fields can change (a variant save in a grouped list, a new image, a
 *   new source text) are read again with only the pages that hold them.
 * - The list keeps every row it has shown, in place, even one that no longer matches its filter:
 *   rows never disappear from under the reader. Since a row that left the server's list moves
 *   every later row one place up, the next page starts that many places earlier.
 */
export class ContentEditorQueueSync implements ContentEditorQueueRowSync {
  readonly pending = new ContentEditorPendingRowMutations();
  private ports: ContentEditorQueueSyncPorts | null = null;
  private keyHash = "";
  /** Increases with every local write, so a page read before a write cannot undo it. */
  private writeSequence = 0;
  private readonly rowWrites = new Map<string, number>();
  /** Loaded rows of the open list that may have left the server's list since its last page. */
  private readonly movedRows = new Set<string>();
  private batchedRefreshIds = new Set<string>();
  private batchedRefresh: Promise<void> | null = null;
  private unknownRefresh: Promise<void> | null = null;
  private lastUnknownRefreshAt = Number.NEGATIVE_INFINITY;
  private disposed = false;

  constructor(
    private readonly queryClient: QueryClient,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Latest inputs from React. A new list starts with nothing moved. */
  configure(ports: ContentEditorQueueSyncPorts) {
    const keyHash = hashKey(ports.queryKey);
    if (keyHash !== this.keyHash) {
      this.keyHash = keyHash;
      this.movedRows.clear();
      this.batchedRefreshIds = new Set();
    }
    this.ports = ports;
  }

  get scope(): ContentEditorQueueSyncScope | null {
    return this.ports?.scope ?? null;
  }

  /** Rows of the open list that may have left the server's list. For tests and diagnostics. */
  get movedRowIds(): ReadonlySet<string> {
    return this.movedRows;
  }

  /** Starts, or starts again after {@link dispose} (React runs effects twice in development). */
  start() {
    this.disposed = false;
  }

  dispose() {
    this.disposed = true;
    this.pending.resetForFileScope();
    this.movedRows.clear();
    this.batchedRefreshIds.clear();
  }

  beginRowMutation(mutation: ContentEditorRowMutation): ContentEditorPendingRowMutationHandle {
    const id = this.pending.begin(mutation);
    // Scope of the list the edit was made in, even if the reader opens another before it lands.
    const scope = this.ports?.scope ?? null;
    let settled = false;
    return {
      confirm: (confirmed = mutation) => {
        if (settled) return;
        settled = true;
        if (scope && !this.disposed) {
          this.writeRows(scope, confirmed);
          this.noteRowsChanged(confirmed.segmentIds);
        }
        // The re-render this causes reads the query's cache, which already holds the write.
        this.pending.settle(id);
      },
      reject: () => {
        if (settled) return;
        settled = true;
        this.pending.settle(id);
      },
    };
  }

  noteRowsChanged(segmentIds: readonly string[]) {
    if (!this.ports?.rowsCanMove) {
      return;
    }
    for (const segmentId of segmentIds) {
      this.movedRows.add(segmentId);
    }
  }

  /**
   * The parameters to read a page with, given rows that left since the last page, and a callback
   * to run once the page has arrived. Rows count as made up for only when the read succeeds: a
   * cancelled read leaves them for the next one.
   */
  prepareFetch(
    queryKey: QueryKey,
    param: ProjectFileContentEditorQueuePageParam,
  ): { param: ProjectFileContentEditorQueuePageParam; commit: () => void } {
    if (hashKey(queryKey) !== this.keyHash) {
      return { param, commit: () => undefined };
    }
    if (param.offset <= 0) {
      // The list is read from its start: nothing earlier can have moved.
      return { param, commit: () => this.movedRows.clear() };
    }
    const loaded = loadedQueueRowIds(
      this.queryClient.getQueryData<ContentEditorQueueData>(queryKey),
    );
    const moved = [...this.movedRows].filter((segmentId) => loaded.has(segmentId));
    return {
      param: rewoundPageParam(param, moved.length),
      commit: () => {
        for (const segmentId of moved) {
          this.movedRows.delete(segmentId);
        }
      },
    };
  }

  refreshRows(segmentIds: readonly string[]): Promise<void> {
    for (const segmentId of segmentIds) {
      this.batchedRefreshIds.add(segmentId);
    }
    if (this.batchedRefresh) {
      return this.batchedRefresh;
    }
    // Calls made in the same task share one read per page.
    this.batchedRefresh = Promise.resolve().then(async () => {
      const ids = this.batchedRefreshIds;
      this.batchedRefreshIds = new Set();
      this.batchedRefresh = null;
      if (ids.size > 0) {
        await this.refreshPages((data) => queuePagesHoldingRows(data, ids));
      }
    });
    return this.batchedRefresh;
  }

  async refreshAfterUnknownChanges(options?: { throttleMs?: number }): Promise<void> {
    const ports = this.ports;
    if (!ports || !(ports.rowsCanMove || ports.grouped)) {
      return;
    }
    if (this.unknownRefresh) {
      return this.unknownRefresh;
    }
    const throttleMs = options?.throttleMs ?? 0;
    if (throttleMs > 0 && this.now() - this.lastUnknownRefreshAt < throttleMs) {
      return;
    }
    this.lastUnknownRefreshAt = this.now();
    this.unknownRefresh = this.refreshPages((data) => data.pages.map((_, index) => index), {
      allPages: true,
    }).finally(() => {
      this.unknownRefresh = null;
    });
    return this.unknownRefresh;
  }

  /**
   * Rows changed somewhere else (a restored revision): their translations changed, so they may
   * have left the list, and a grouped row's summary may be out of date.
   */
  async afterRowsChangedElsewhere(segmentIds: readonly string[]) {
    this.noteRowsChanged(segmentIds);
    if (this.ports?.grouped) {
      await this.refreshRows(segmentIds);
    }
  }

  dropInactiveLists() {
    if (this.ports) {
      dropInactiveContentEditorQueues(this.queryClient, this.ports.scope);
    }
  }

  private writeRows(scope: ContentEditorQueueSyncScope, mutation: ContentEditorRowMutation) {
    this.writeSequence += 1;
    for (const segmentId of mutation.segmentIds) {
      this.rowWrites.set(segmentId, this.writeSequence);
    }
    writeRowMutationToCachedQueues(this.queryClient, scope, mutation);
  }

  private async refreshPages(
    pickPages: (data: ContentEditorQueueData) => number[],
    options?: { allPages?: boolean },
  ) {
    const ports = this.ports;
    if (!ports || this.disposed) {
      return;
    }
    const { queryKey } = ports;
    const keyHash = this.keyHash;
    const data = this.queryClient.getQueryData<ContentEditorQueueData>(queryKey);
    if (!data || data.pages.length === 0) {
      return;
    }
    const indexes = pickPages(data);
    if (indexes.length === 0) {
      return;
    }
    const startSequence = this.writeSequence;
    const keepLocal = (segmentId: string) => (this.rowWrites.get(segmentId) ?? 0) > startSequence;
    const freshIds = new Set<string>();
    let complete = true;

    await mapWithConcurrency(indexes, QUEUE_REFRESH_CONCURRENCY, async (index) => {
      const pageParam = data.pageParams[index];
      let fresh: ProjectFileContentEditorQueuePage;
      try {
        fresh = await ports.fetchPage(refreshPageParam(data, index));
      } catch {
        // A failed read leaves the rows as they were; the next edit or list change tries again.
        complete = false;
        return;
      }
      for (const segment of fresh.segments) {
        freshIds.add(segment.externalStringId);
      }
      if (this.disposed || this.keyHash !== keyHash) {
        complete = false;
        return;
      }
      this.queryClient.setQueryData<ContentEditorQueueData>(queryKey, (current) => {
        if (!current) {
          return current;
        }
        // The page is found by its parameters' object, which page writes and structural sharing
        // keep while the parameters are equal. A list that was reset has new parameter objects,
        // and this answer no longer applies.
        const at = current.pageParams.indexOf(pageParam as ProjectFileContentEditorQueuePageParam);
        const page = at >= 0 ? current.pages[at] : undefined;
        if (!page) {
          complete = false;
          return current;
        }
        const merged = mergeRefreshedQueuePage(page, fresh, keepLocal);
        if (merged === page) {
          return current;
        }
        const pages = [...current.pages];
        pages[at] = merged;
        return { ...current, pages };
      });
    });

    if (options?.allPages && complete && this.keyHash === keyHash) {
      // Every loaded page was read in today's order, so the rows the list holds but the server
      // no longer lists are exactly the ones that left: the next page makes up for those.
      const loaded = loadedQueueRowIds(this.queryClient.getQueryData(queryKey));
      const readIds = loadedQueueRowIds(data);
      this.movedRows.clear();
      if (ports.rowsCanMove) {
        for (const segmentId of readIds) {
          if (loaded.has(segmentId) && !freshIds.has(segmentId)) {
            this.movedRows.add(segmentId);
          }
        }
      }
    }
  }
}

const registries = new WeakMap<QueryClient, Set<ContentEditorQueueSync>>();

/** Makes an open queue reachable by {@link syncContentEditorQueuesAfterChange}. */
export function registerContentEditorQueueSync(
  queryClient: QueryClient,
  sync: ContentEditorQueueSync,
): () => void {
  let syncs = registries.get(queryClient);
  if (!syncs) {
    syncs = new Set();
    registries.set(queryClient, syncs);
  }
  syncs.add(sync);
  return () => {
    syncs.delete(sync);
  };
}

/**
 * Brings the project's queues up to date after a change made outside the editor's own row
 * mutations, such as an AI job or a restored revision. Open lists update in place, reading only
 * what can have changed; lists nothing shows are dropped and load fresh when opened again.
 */
export async function syncContentEditorQueuesAfterChange(
  queryClient: QueryClient,
  scope: ContentEditorQueueSyncScope,
  options?: {
    /** The rows that changed, when known. */
    segmentIds?: readonly string[];
    /** Skip the read when the last one was this recent; for changes that keep coming. */
    throttleMs?: number;
  },
) {
  dropInactiveContentEditorQueues(queryClient, scope);
  const syncs = [...(registries.get(queryClient) ?? [])].filter(
    (sync) =>
      sync.scope?.organizationSlug === scope.organizationSlug &&
      sync.scope?.projectId === scope.projectId,
  );
  await Promise.all(
    syncs.map(async (sync) => {
      const segmentIds = options?.segmentIds;
      if (segmentIds) {
        await sync.afterRowsChangedElsewhere(segmentIds);
        return;
      }
      await sync.refreshAfterUnknownChanges({ throttleMs: options?.throttleMs });
    }),
  );
}
