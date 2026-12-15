"use client";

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
import type { QueryClient } from "@tanstack/react-query";

/*
 * Budgets for queries nothing on screen reads any more. A translator scrolls back
 * through rows they already saw, so a loaded row's translation must stay cached for
 * the whole session: dropping it means a refetch and a skeleton on every revisit.
 * Queries a mounted row or the open queue still observe are never evicted.
 */
export const CAT_TARGET_CACHE_BYTES = 32 * 1024 * 1024;
export const CAT_TARGET_CACHE_CELLS = 10_000;
export const CAT_QUEUE_CACHE_BYTES = 16 * 1024 * 1024;
export const CAT_QUEUE_CACHE_ENTRIES = 6;
/** A row's translation outlives its row: the row unmounts as soon as it scrolls away. */
export const CAT_TARGET_GC_TIME = 30 * 60_000;
export const CAT_QUEUE_GC_TIME = 10 * 60_000;
const installed = new WeakSet<QueryClient>();
const payloadSizes = new WeakMap<object, number>();

/** UTF-16 payload estimate. Entry count separately bounds observer/query overhead. */
export function retainedBytes(value: unknown): number {
  // Infinite queries get a new data object on every page while the pages already
  // loaded keep their identity: size each page once instead of the whole list again.
  if (isInfiniteData(value)) {
    return value.pages.reduce<number>((sum, page) => sum + retainedBytes(page), 0);
  }
  if (typeof value !== "object" || value === null) return JSON.stringify(value)?.length * 2 || 0;
  const cached = payloadSizes.get(value);
  if (cached !== undefined) return cached;
  const size = JSON.stringify(value).length * 2;
  payloadSizes.set(value, size);
  return size;
}

function isInfiniteData(value: unknown): value is { pages: unknown[]; pageParams: unknown[] } {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as { pages?: unknown }).pages) &&
    Array.isArray((value as { pageParams?: unknown }).pageParams)
  );
}

export function enforceEditorCacheBudget(client: QueryClient) {
  for (const [prefix, budget, maxEntries] of [
    ["project-file-content-editor-segment-target", CAT_TARGET_CACHE_BYTES, CAT_TARGET_CACHE_CELLS],
    ["project-file-content-editor-queue", CAT_QUEUE_CACHE_BYTES, CAT_QUEUE_CACHE_ENTRIES],
  ] as const) {
    const queries = client.getQueryCache().findAll({ queryKey: [prefix] });
    let count = queries.length;
    let bytes = queries.reduce((sum, query) => sum + retainedBytes(query.state.data), 0);
    // Sizes are cached per payload, so this is cheap; skip the sort when within budget.
    if (bytes <= budget && count <= maxEntries) continue;
    const candidates = queries
      .filter((query) => query.getObserversCount() === 0 && query.state.fetchStatus === "idle")
      .sort((a, b) => a.state.dataUpdatedAt - b.state.dataUpdatedAt);
    for (const query of candidates) {
      if (bytes <= budget && count <= maxEntries) break;
      bytes -= retainedBytes(query.state.data);
      count--;
      client.removeQueries({ queryKey: query.queryKey, exact: true });
    }
  }
}

export function installEditorCacheBudget(client: QueryClient) {
  if (installed.has(client)) return;
  installed.add(client);
  let scheduled = false;
  client.getQueryCache().subscribe((event) => {
    if (
      event.type === "removed" ||
      scheduled ||
      !String(event.query.queryKey[0]).startsWith("project-file-content-editor-")
    )
      return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      enforceEditorCacheBudget(client);
    });
  });
}
