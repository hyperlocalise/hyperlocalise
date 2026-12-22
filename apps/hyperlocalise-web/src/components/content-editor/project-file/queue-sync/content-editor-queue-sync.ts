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
import {
  hashKey,
  type Query,
  type QueryCacheNotifyEvent,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";

import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import type {
  ProjectFileContentEditorQueuePage,
  ProjectFileContentEditorQueuePageParam,
} from "../project-file-content-editor-api";
import { liveRowMutations, type ContentEditorLiveRow } from "./content-editor-live-row";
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
    (data: unknown) => applyRowMutationToCachedQueue(data, mutation),
  );
}

/** A mutation applied to one cached queue value: an infinite list or a single page. */
function applyRowMutationToCachedQueue(data: unknown, mutation: ContentEditorRowMutation): unknown {
  if (isQueueData(data)) {
    return applyRowMutationsToQueueData(data, [mutation]);
  }
  if (isQueuePage(data)) {
    const segments = applyRowMutationsToRows(data.segments, [mutation]);
    return segments === data.segments ? data : { ...data, segments: [...segments] };
  }
  return data;
}

/**
 * A local write made while a read of the same list was in flight. TanStack Query builds a read's
 * result from the pages it started with and then replaces the cache, so the write is lost when
 * the read lands. It is applied again, in order with the other late writes, to each list whose
 * read was in flight, once that read has ended.
 */
type ContentEditorLateWrite = {
  apply: (data: unknown) => unknown;
  /** Hashes of the lists whose read was in flight when the write was made. */
  queryHashes: Set<string>;
  /** Runs once the write has been applied again to every one of them. */
  done?: () => void;
};

/** Removes the project's cached queues that nothing on screen reads. */
export function dropInactiveContentEditorQueues(
  queryClient: QueryClient,
  scope: ContentEditorQueueSyncScope,
  options: { keepQueryHash?: string | null } = {},
) {
  for (const query of queryClient
    .getQueryCache()
    .findAll({ queryKey: contentEditorQueueScopeKey(scope) })) {
    if (query.getObserversCount() === 0 && query.queryHash !== options.keepQueryHash) {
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
  /** A read asked for while {@link unknownRefresh} ran, which may predate the change. */
  private followingUnknownRefresh: Promise<void> | null = null;
  /**
   * What the last complete read of the open list's pages found and left out, to keep its rows in
   * place: rows on those pages, and whether rows now follow a list that had ended.
   */
  unlisted: { rowIds: ReadonlySet<string>; hasMoreRows: boolean } | null = null;
  private lastUnknownRefreshAt = Number.NEGATIVE_INFINITY;
  private disposed = false;
  /** Writes to apply again when the reads in flight at the time they were made end. */
  private lateWrites: ContentEditorLateWrite[] = [];
  private unsubscribeQueryCache: (() => void) | null = null;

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
    this.lateWrites = [];
    this.unsubscribeQueryCache?.();
    this.unsubscribeQueryCache = null;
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
        if (!scope || this.disposed) {
          this.pending.settle(id);
          return;
        }
        this.writeRows(scope, confirmed);
        this.noteRowsChanged(confirmed.segmentIds);
        // Another list nothing shows can't take the row in or out with the write above: a
        // filter the row now matches would miss it. Drop them, so going back to one reads it
        // again instead of showing it as it was for the next 30 seconds.
        dropInactiveContentEditorQueues(this.queryClient, scope, { keepQueryHash: this.keyHash });
        const inFlight = this.fetchingQueues(contentEditorQueueScopeKey(scope));
        if (inFlight.length === 0) {
          // The re-render this causes reads the query's cache, which already holds the write.
          this.pending.settle(id);
          return;
        }
        // A read in flight would put back the rows it started with. Keep showing the change as
        // pending until every such read has ended and the change has been written again.
        this.pending.replace(id, confirmed);
        this.addLateWrite({
          apply: (data) => applyRowMutationToCachedQueue(data, confirmed),
          queryHashes: new Set(inFlight.map((query) => query.queryHash)),
          done: () => this.pending.settle(id),
        });
      },
      reject: () => {
        if (settled) return;
        settled = true;
        this.pending.settle(id);
      },
    };
  }

  /**
   * Writes what the live feed says about loaded rows of the open list. Rows that already say so
   * keep their object. Edits still waiting on the server stay on top of them.
   */
  applyLiveRows(live: ReadonlyMap<string, ContentEditorLiveRow>) {
    const ports = this.ports;
    if (!ports || this.disposed || live.size === 0) {
      return;
    }
    const data = this.queryClient.getQueryData<ContentEditorQueueData>(ports.queryKey);
    const mutations = (data?.pages ?? []).flatMap((page) =>
      page.segments.flatMap((row) => {
        const values = live.get(row.externalStringId);
        return values ? liveRowMutations(row, values) : [];
      }),
    );
    if (mutations.length === 0) {
      return;
    }
    const inFlight = this.fetchingQueues(contentEditorQueueScopeKey(ports.scope));
    for (const mutation of mutations) {
      this.writeRows(ports.scope, mutation);
      if (inFlight.length > 0) {
        this.addLateWrite({
          apply: (cached) => applyRowMutationToCachedQueue(cached, mutation),
          queryHashes: new Set(inFlight.map((query) => query.queryHash)),
        });
      }
    }
    this.noteRowsChanged(mutations.flatMap((mutation) => mutation.segmentIds));
    // How often a source repeats, and whether it can be edited, follow from its text.
    const resourced = mutations.filter((mutation) => mutation.kind === "set_source_text");
    if (resourced.length > 0) {
      void this.refreshRows(resourced.flatMap((mutation) => mutation.segmentIds));
    }
  }

  noteRowsChanged(segmentIds: readonly string[]) {
    if (!this.ports?.rowsCanMove) {
      return;
    }
    for (const segmentId of segmentIds) {
      this.movedRows.add(segmentId);
    }
    // The open list keeps these rows in place while it shows, but its cache no longer matches
    // its filter: mark it stale without reading it, so going back to it later reads it again.
    void this.queryClient
      .invalidateQueries({ queryKey: this.ports.queryKey, exact: true, refetchType: "none" })
      .catch(() => undefined);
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
    const throttleMs = options?.throttleMs ?? 0;
    if (this.unknownRefresh) {
      if (throttleMs > 0) {
        return this.unknownRefresh;
      }
      // The read running may have started before the change it is asked for (a job's last
      // writes): read once more when it ends. Calls made meanwhile share that read.
      this.followingUnknownRefresh ??= this.unknownRefresh.then(() => {
        this.followingUnknownRefresh = null;
        return this.refreshAfterUnknownChanges();
      });
      return this.followingUnknownRefresh;
    }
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

  /** The cached queues under this key whose read is in flight, or paused until back online. */
  private fetchingQueues(queryKey: QueryKey): Query[] {
    return this.queryClient
      .getQueryCache()
      .findAll({ queryKey })
      .filter((query) => query.state.fetchStatus !== "idle");
  }

  private addLateWrite(write: ContentEditorLateWrite) {
    this.lateWrites.push(write);
    this.unsubscribeQueryCache ??= this.queryClient
      .getQueryCache()
      .subscribe((event) => this.onQueryCacheEvent(event));
  }

  private onQueryCacheEvent(event: QueryCacheNotifyEvent) {
    const { query } = event;
    const removed = event.type === "removed";
    if (!removed && query.state.fetchStatus !== "idle") {
      return;
    }
    const writes = this.lateWrites.filter((write) => write.queryHashes.has(query.queryHash));
    if (writes.length === 0) {
      return;
    }
    // The read has ended and replaced the list: apply the writes it lost again, in order. This
    // runs before observers are told, since TanStack Query tells them on a later task.
    for (const write of writes) {
      write.queryHashes.delete(query.queryHash);
    }
    void Promise.resolve().then(() => {
      if (this.disposed) {
        return;
      }
      if (!removed) {
        this.queryClient.setQueryData<unknown>(query.queryKey, (data: unknown) =>
          writes.reduce((current, write) => write.apply(current), data),
        );
      }
      for (const write of writes) {
        if (write.queryHashes.size === 0) {
          this.lateWrites = this.lateWrites.filter((other) => other !== write);
          write.done?.();
        }
      }
      if (this.lateWrites.length === 0) {
        this.unsubscribeQueryCache?.();
        this.unsubscribeQueryCache = null;
      }
    });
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
    let hasMoreRows = false;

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
      if (index === data.pages.length - 1) {
        hasMoreRows = Boolean(fresh.pagination?.hasMore && !data.pages[index].pagination?.hasMore);
      }
      if (this.disposed || this.keyHash !== keyHash) {
        complete = false;
        return;
      }
      const merge = (current: ContentEditorQueueData | undefined) => {
        if (!current) {
          return current;
        }
        // The page is found by its parameters' object, which page writes and structural sharing
        // keep while the parameters are equal. A list that was reset has new parameter objects,
        // and this answer no longer applies.
        const at = current.pageParams.indexOf(pageParam as ProjectFileContentEditorQueuePageParam);
        const page = at >= 0 ? current.pages[at] : undefined;
        if (!page) {
          return undefined;
        }
        const merged = mergeRefreshedQueuePage(page, fresh, keepLocal);
        if (merged === page) {
          return current;
        }
        const pages = [...current.pages];
        pages[at] = merged;
        return { ...current, pages };
      };
      this.queryClient.setQueryData<ContentEditorQueueData>(queryKey, (current) => {
        const next = merge(current);
        if (current && !next) {
          complete = false;
          return current;
        }
        return next;
      });
      // A page read in flight would put back the rows it started with: merge again once it ends.
      const inFlight = this.fetchingQueues(queryKey).filter(
        (query) => query.queryHash === hashKey(queryKey),
      );
      if (inFlight.length > 0) {
        this.addLateWrite({
          apply: (data) => (isQueueData(data) ? (merge(data) ?? data) : data),
          queryHashes: new Set(inFlight.map((query) => query.queryHash)),
        });
      }
    });

    if (options?.allPages) this.unlisted = null;
    if (options?.allPages && complete && this.keyHash === keyHash) {
      // Every loaded page was read in today's order, so the rows the list holds but the server
      // no longer lists are exactly the ones that left: the next page makes up for those.
      const loaded = loadedQueueRowIds(this.queryClient.getQueryData(queryKey));
      const readIds = loadedQueueRowIds(data);
      this.unlisted = {
        rowIds: new Set([...freshIds].filter((segmentId) => !loaded.has(segmentId))),
        hasMoreRows,
      };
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
    /**
     * Rows that may have changed, or may change while the list is read, such as the strings a
     * running job translates. A filtered list starts its next page earlier by those it has
     * loaded, so the rows that move up when they leave are not skipped.
     */
    maybeChangedSegmentIds?: readonly string[];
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
      if (options?.maybeChangedSegmentIds) {
        sync.noteRowsChanged(options.maybeChangedSegmentIds);
      }
      if (segmentIds) {
        await sync.afterRowsChangedElsewhere(segmentIds);
        return;
      }
      await sync.refreshAfterUnknownChanges({ throttleMs: options?.throttleMs });
    }),
  );
}
