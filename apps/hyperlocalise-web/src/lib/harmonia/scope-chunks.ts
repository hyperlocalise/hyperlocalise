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
  CACHE_KINDS,
  type Cache,
  type CacheKind,
  type CacheRows,
  ROW_ID,
  emptyCache,
} from "./replica";

/**
 * Rows in one stored record. A change rewrites the record it is in, so fewer rows make a change
 * cheaper, and a first store dearer. Measured in scripts/harmonia-replica-bench.
 */
export const CHUNK_ROWS = 500;

type Row = CacheRows[CacheKind];
/** Some rows of one kind, as they are stored. */
export type Chunk = { kind: CacheKind; index: number; rows: Row[] };
/** The rows of every chunk as last stored, by kind and index. */
export type Chunks = Record<CacheKind, Row[][]>;

/** About the space a value takes. Browsers store other scripts than Latin in two bytes a letter. */
function sizeOf(value: unknown): number {
  if (typeof value === "string") return value.length * (/[\u0100-\uffff]/.test(value) ? 2 : 1);
  if (typeof value !== "object" || value === null) return 1;
  return Object.values(value).reduce((sum: number, part) => sum + sizeOf(part), 0);
}
/** The size that a limit on the replica counts. */
export const chunkBytes = ({ rows }: Chunk) => rows.reduce((sum, row) => sum + sizeOf(row), 0);

/** The key a row has in its map of the cache. */
const idOf = (kind: CacheKind, row: Row) => (ROW_ID[kind] as (row: Row) => string)(row);

export const emptyChunks = () =>
  Object.fromEntries(CACHE_KINDS.map((kind) => [kind, []])) as unknown as Chunks;

/**
 * Brings `chunks` up to date with the cache, and returns the ones that changed. One without rows
 * is no longer needed. Rows are compared by reference, since the cache never changes one in place.
 */
export function updateChunks(chunks: Chunks, cache: Cache): Chunk[] {
  const changed: Chunk[] = [];
  for (const kind of CACHE_KINDS) {
    const current: ReadonlyMap<string, Row> = cache[kind];
    const stored = chunks[kind];
    const dirty = new Set<number>();
    let kept = 0;
    for (const [index, rows] of stored.entries()) {
      let isDirty = false;
      for (const row of rows) {
        const now = current.get(idOf(kind, row));
        if (now) kept++;
        if (now !== row) isDirty = true;
      }
      if (!isDirty) continue;
      stored[index] = rows.flatMap((row) => current.get(idOf(kind, row)) ?? []);
      dirty.add(index);
    }
    if (current.size > kept) {
      const known = new Set(stored.flatMap((rows) => rows.map((row) => idOf(kind, row))));
      for (const [id, row] of current) {
        if (known.has(id)) continue;
        // Only the last chunk grows, so that reading them in order keeps the order of the rows.
        if ((stored.at(-1)?.length ?? CHUNK_ROWS) >= CHUNK_ROWS) stored.push([]);
        stored[stored.length - 1].push(row);
        dirty.add(stored.length - 1);
      }
    }
    for (const index of dirty) changed.push({ kind, index, rows: stored[index] });
  }
  return changed;
}

/** The cache that stored chunks hold, given in the order of their index. */
export function readChunks(cursor: string, stored: readonly Chunk[]) {
  const cache = emptyCache(cursor);
  const chunks = emptyChunks();
  for (const { kind, index, rows } of stored) {
    // Chunks that lost all their rows are not stored.
    while (chunks[kind].length < index) chunks[kind].push([]);
    chunks[kind].push(rows);
    const target = cache[kind] as Map<string, Row>;
    for (const row of rows) target.set(idOf(kind, row), row);
  }
  return { cache, chunks };
}
