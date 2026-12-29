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
import { create } from "@bufbuild/protobuf";

import { BrowserDatabase, deleteIndexedDb } from "./browser-database";
import { RejectedSchema } from "./gen/harmonia/v1/mutation_pb";
import {
  CACHE_KINDS,
  type Cache,
  type Outcome,
  type Owner,
  type Pending,
  type Queue,
  type Replica,
  editText,
  emptyCache,
  restoreQueue,
  scopeKey,
  settleQueue,
  supersedes,
} from "./replica";
import {
  type Chunk,
  type Chunks,
  chunkBytes,
  emptyChunks,
  readChunks,
  updateChunks,
} from "./scope-chunks";

/** Holds the unsent edits, which exist nowhere else. */
export const HARMONIA_DATABASE = "harmonia";
const QUEUE_VERSION = 4;
const QUEUES = "queues";
/** Where versions 1 to 3 kept the rows. */
const OLD_ROWS = ["translations", "scopes", "chunks"];

/**
 * The rows are in a database of their own, which is deleted when a person signs out. Firefox and
 * Safari leave rows that are only cleared in their files.
 */
export const rowsDatabase = (name = HARMONIA_DATABASE) => `${name}-rows`;
const ROWS_VERSION = 1;
/** One {@link Header} for each scope. */
const SCOPES = "scopes";
/** The scopes' rows, by scope, kind and index. */
const CHUNKS = "chunks";

/**
 * How much the web app keeps, by the size of the rows. On disk it is up to twice that. Measured in
 * scripts/harmonia-replica-bench.
 */
export const MAX_WEB_ROWS_BYTES = 100_000_000;
/** Another tab can still be sending an edit younger than this. */
export const UNSENT_AFTER_MS = 60_000;
/** How long the tab that saved a scope last is left to save it alone. */
export const SAVED_BY_ONE_TAB_MS = 5 * 60_000;

type Header = {
  cursor: string;
  /** Another one for each save, so that a tab can tell whether the last save was its own. */
  revision: string;
  /** Milliseconds since 1970. */
  savedAt: number;
  /** When the scope was last opened or saved. */
  usedAt: number;
  /** The size of its rows, about. */
  bytes: number;
};
type StoredChunk = Chunk & { bytes: number };
/** What is stored of a cache: the size of each chunk is by {@link chunkKey}. */
type Saved = { revision: string; chunks: Chunks; sizes: Map<string, number> };

const chunkKey = ({ kind, index }: Chunk) => `${kind}:${index}`;
const sum = (sizes: Iterable<number>) => [...sizes].reduce((total, size) => total + size, 0);

/** Every key that starts with this person in this workspace. */
export const ownerRange = ({ userId, organizationId }: Owner) =>
  IDBKeyRange.bound([userId, organizationId], [userId, organizationId, []]);

const scopeId = (owner: Owner, scope: Pending["scope"]) => [
  owner.userId,
  owner.organizationId,
  scopeKey(scope),
];

/** The scope's header, and all of its chunks. */
const scopeRange = (id: string[]) => IDBKeyRange.bound(id, [...id, []]);

/** Every key of anyone else, or of this person in another workspace. */
export function rowsOfOthers(owner: Owner) {
  const { lower, upper } = ownerRange(owner);
  return [IDBKeyRange.upperBound(lower, true), IDBKeyRange.lowerBound(upper, true)];
}

type ReplicaOptions = {
  /** The scopes opened longest ago make room for new ones above this. Without it nothing does. */
  maxBytes?: number;
  /**
   * Says which scopes do not count and always stay, by their `scopeKey`, as files that a person
   * chose to keep. Asked once for every save.
   */
  exempt?: () => (key: string) => boolean;
  /**
   * Whether the person has signed out. The queues are stored no more from then on, so that a change
   * on its way does not bring back the ones that signing out deleted.
   */
  hasEnded?: () => boolean;
};

/** The keys of everyone's queues but this person's, whose own stay in every workspace. */
const queuesOfOthers = (userId: string) => [
  IDBKeyRange.upperBound([userId], true),
  IDBKeyRange.lowerBound([userId, []], true),
];

/** Adds the edits of a queue that is no longer stored to the one that took its place. */
function putBack(queue: Queue, lost: Queue) {
  const ids = new Set(queue.edits.map(({ mutation }) => mutation.mutationId));
  for (const edit of structuredClone(lost.edits)) {
    if (ids.has(edit.mutation.mutationId)) continue;
    queue.counter += BigInt(1);
    queue.edits.push({ ...edit, mutation: { ...edit.mutation, counter: queue.counter } });
  }
  const refusedIds = new Set(queue.rejected?.map(({ mutation }) => mutation.mutationId));
  const refused = structuredClone(lost.rejected ?? []).filter(
    ({ mutation }) => !refusedIds.has(mutation.mutationId),
  );
  if (refused.length) queue.rejected = [...refused, ...(queue.rejected ?? [])];
}

export class IndexedDbReplica implements Replica {
  private readonly queues: BrowserDatabase;
  private readonly rows: BrowserDatabase;
  private readonly maxBytes: number;
  private readonly exempt: NonNullable<ReplicaOptions["exempt"]>;
  private readonly hasEnded: NonNullable<ReplicaOptions["hasEnded"]>;
  /**
   * What is stored of the caches this replica loaded or stored, by their `keys`: a new snapshot
   * has other maps, and is stored whole.
   */
  private readonly saved = new WeakMap<Cache["keys"], Saved>();
  /**
   * The caches there was no room for, by their `keys`. Their size is not worked out again for every
   * change, only once they have fewer rows.
   */
  private readonly unfit = new WeakMap<Cache["keys"], { bytes: number; rows: number }>();
  /** The queues as last read or changed here, for when the browser cleared its storage. */
  private readonly lastQueues = new Map<string, Queue>();
  /** The scopes that are open here, with what tells the other tabs that they no longer are. */
  private readonly opened = new Map<string, () => void>();

  constructor(name = HARMONIA_DATABASE, options: ReplicaOptions = {}) {
    this.maxBytes = options.maxBytes ?? Infinity;
    this.exempt = options.exempt ?? (() => () => false);
    this.hasEnded = options.hasEnded ?? (() => false);
    this.queues = new BrowserDatabase(name, QUEUE_VERSION, (db) => {
      // Rows can be read again from the server. Unsent edits exist nowhere else.
      for (const store of OLD_ROWS)
        if (db.objectStoreNames.contains(store)) db.deleteObjectStore(store);
      if (!db.objectStoreNames.contains(QUEUES)) db.createObjectStore(QUEUES);
    });
    this.rows = new BrowserDatabase(rowsDatabase(name), ROWS_VERSION, (db) => {
      for (const store of [SCOPES, CHUNKS]) db.createObjectStore(store);
    });
  }

  async load(owner: Owner, scope: Pending["scope"]): Promise<Cache> {
    const id = scopeId(owner, scope);
    this.hold(id);
    const { header, stored } = await this.rows.run([SCOPES, CHUNKS], "readonly", (tx) => {
      const header: IDBRequest<Header | undefined> = tx.objectStore(SCOPES).get(id);
      const stored: IDBRequest<StoredChunk[]> = tx.objectStore(CHUNKS).getAll(scopeRange(id));
      return () => ({ header: header.result, stored: stored.result });
    });
    if (!header) return emptyCache();
    const { cache, chunks } = readChunks(header.cursor, stored);
    const sizes = new Map(stored.map((chunk) => [chunkKey(chunk), chunk.bytes]));
    this.saved.set(cache.keys, { revision: header.revision, chunks, sizes });
    // Only decides what goes first, so it is not worth a failed read.
    if (this.maxBytes < Infinity) void this.touch(id).catch(() => {});
    return cache;
  }

  /** The scope is no longer open here, so its rows may make room for others. */
  release(owner: Owner, scope: Pending["scope"]) {
    const name = this.lockName(scopeId(owner, scope));
    this.opened.get(name)?.();
    this.opened.delete(name);
  }

  /**
   * Writes only the chunks that changed since this replica loaded or stored the cache.
   *
   * The rows must never be older than the cursor they are stored with, or a change would be missed
   * for good. Two tabs that each wrote their own chunks could do that. So a tab that finds a save
   * of another one leaves the scope to it for a while, and then stores all of its rows. What is
   * stored can be behind this tab until then, which its cursor says.
   *
   * Scopes that no tab has open make room when there is too little. A scope that does not fit even
   * then is not stored: it is read from the server the next time.
   */
  async store(owner: Owner, scope: Pending["scope"], cache: Cache): Promise<void> {
    const id = scopeId(owner, scope);
    const name = this.lockName(id);
    // Signing out closes the scope and deletes the rows. A save on its way must not bring them back.
    const isOpen = this.opened.has(name) ? () => this.opened.has(name) : () => true;
    try {
      if (await this.write(id, cache, isOpen)) return;
      await this.write(id, cache, isOpen, await this.openedAnywhere());
    } catch (error) {
      // Nothing was written, so the next store writes everything.
      this.saved.delete(cache.keys);
      throw error;
    }
  }

  /** Stores a scope, and says whether there was room. Without `kept`, nothing makes room for it. */
  private write(
    id: string[],
    cache: Cache,
    isOpen: () => boolean,
    kept?: ReadonlySet<string>,
  ): Promise<boolean> {
    return this.rows.run([SCOPES, CHUNKS], "readwrite", (tx) => {
      const scopes = tx.objectStore(SCOPES);
      const stored = tx.objectStore(CHUNKS);
      let fits = true;
      const save = (header: Header | undefined, others?: Map<string[], Header>) => {
        if (!isOpen()) return;
        const saved = this.saved.get(cache.keys);
        const isOwnSave = saved !== undefined && saved.revision === header?.revision;
        const now = Date.now();
        if (saved && header && !isOwnSave) {
          if (Math.abs(now - header.savedAt) < SAVED_BY_ONE_TAB_MS) return;
        }
        const rows = sum(CACHE_KINDS.map((kind) => cache[kind].size));
        const unfit = isOwnSave ? undefined : this.unfit.get(cache.keys);
        if (unfit && rows >= unfit.rows && !this.leaving(others, unfit.bytes, kept)) {
          fits = false;
          return;
        }
        const chunks = isOwnSave ? saved.chunks : emptyChunks();
        const sizes = isOwnSave ? saved.sizes : new Map<string, number>();
        const changed = updateChunks(chunks, cache).map((chunk) => ({
          ...chunk,
          bytes: chunkBytes(chunk),
        }));
        for (const chunk of changed) {
          if (chunk.rows.length) sizes.set(chunkKey(chunk), chunk.bytes);
          else sizes.delete(chunkKey(chunk));
        }
        const bytes = sum(sizes.values());
        const leaving = this.leaving(others, bytes, kept);
        if (!leaving) {
          fits = false;
          this.unfit.set(cache.keys, { bytes, rows });
          // The chunks are ahead of what is stored now, so the next store writes everything.
          this.saved.delete(cache.keys);
          return;
        }
        for (const other of leaving) {
          scopes.delete(other);
          stored.delete(scopeRange(other));
        }
        if (!isOwnSave) stored.delete(scopeRange(id));
        for (const chunk of changed) {
          const chunkId = [...id, chunk.kind, chunk.index];
          if (chunk.rows.length) stored.put(chunk, chunkId);
          else stored.delete(chunkId);
        }
        const revision = crypto.randomUUID();
        const next: Header = { cursor: cache.cursor, revision, savedAt: now, usedAt: now, bytes };
        scopes.put(next, id);
        this.saved.set(cache.keys, { revision, chunks, sizes });
      };
      if (this.maxBytes === Infinity) {
        const header: IDBRequest<Header | undefined> = scopes.get(id);
        header.onsuccess = () => save(header.result);
      } else {
        const ids = scopes.getAllKeys() as IDBRequest<string[][]>;
        const headers: IDBRequest<Header[]> = scopes.getAll();
        headers.onsuccess = () => {
          const isExempt = this.exempt();
          const others = new Map<string[], Header>();
          let own: Header | undefined;
          for (const [index, other] of ids.result.entries()) {
            const header = headers.result[index];
            if (this.lockName(other) === this.lockName(id)) own = header;
            else if (!isExempt(other[2])) others.set(other, header);
          }
          // One that is exempt needs no room.
          save(own, isExempt(id[2]) ? undefined : others);
        };
      }
      return () => fits;
    });
  }

  /** The scopes to remove so that `bytes` fit, the ones used longest ago first. */
  private leaving(
    others: Map<string[], Header> | undefined,
    bytes: number,
    kept?: ReadonlySet<string>,
  ) {
    if (!others) return [];
    let excess = sum([...others.values()].map((header) => header.bytes)) + bytes - this.maxBytes;
    if (excess <= 0) return [];
    if (!kept) return undefined;
    const leaving: string[][] = [];
    for (const [id, header] of [...others].sort(([, a], [, b]) => a.usedAt - b.usedAt)) {
      if (kept.has(this.lockName(id))) continue;
      leaving.push(id);
      excess -= header.bytes;
      if (excess <= 0) return leaving;
    }
    return undefined;
  }

  private touch(id: string[]) {
    return this.rows.run([SCOPES], "readwrite", (tx) => {
      const scopes = tx.objectStore(SCOPES);
      const header: IDBRequest<Header | undefined> = scopes.get(id);
      header.onsuccess = () => {
        if (header.result) scopes.put({ ...header.result, usedAt: Date.now() }, id);
      };
      return () => {};
    });
  }

  private lockName(id: readonly string[]) {
    return `${this.rows.name}:${JSON.stringify(id)}`;
  }

  /** Notes that the scope is open. With a limit, the other tabs can see that too. */
  private hold(id: string[]) {
    const name = this.lockName(id);
    if (this.opened.has(name)) return;
    const closed = new Promise<void>((resolve) => this.opened.set(name, resolve));
    if (this.maxBytes === Infinity || typeof navigator === "undefined") return;
    void navigator.locks?.request(name, { mode: "shared" }, () => closed).catch(() => {});
  }

  private async openedAnywhere(): Promise<ReadonlySet<string>> {
    const locks = typeof navigator === "undefined" ? undefined : await navigator.locks?.query();
    return new Set([
      ...this.opened.keys(),
      ...(locks?.held ?? []).flatMap(({ name }) => name ?? []),
    ]);
  }

  async remove(owner: Owner, scope: Pending["scope"]): Promise<void> {
    await this.deleteRows([scopeRange(scopeId(owner, scope))]);
  }

  /** Drops the saved rows of everyone, or of everyone else. Unsent edits stay: they are nowhere else. */
  async clearRows(except?: Owner): Promise<void> {
    if (except) await this.deleteRows(rowsOfOthers(except));
    else await this.deleteAllRows();
  }

  /** Whether anyone's edits wait here, or were refused and not dealt with yet. */
  hasEdits(): Promise<boolean> {
    return this.queues.run([QUEUES], "readonly", (tx) => {
      const stored: IDBRequest<Queue[]> = tx.objectStore(QUEUES).getAll();
      return () =>
        stored.result.some(({ edits, rejected }) => edits.length > 0 || Boolean(rejected?.length));
    });
  }

  /**
   * Drops the unsent and refused edits of everyone, or of everyone but this person. They exist
   * nowhere else. A refused one also holds what someone else wrote, and their name.
   */
  async clearQueues(exceptUserId?: string): Promise<void> {
    if (exceptUserId === undefined) {
      this.lastQueues.clear();
      await this.queues.close();
      await deleteIndexedDb(this.queues.name);
      return;
    }
    // The database stays, since this person's edits can be on their way into it.
    await this.queues.run([QUEUES], "readwrite", (tx) => {
      for (const range of queuesOfOthers(exceptUserId)) tx.objectStore(QUEUES).delete(range);
      return () => {};
    });
  }

  /** Deletes the scopes in these ranges, and the database when that leaves nothing in it. */
  private async deleteRows(ranges: IDBKeyRange[]): Promise<void> {
    const isEmptied = await this.rows.run([SCOPES, CHUNKS], "readwrite", (tx) => {
      const scopes = tx.objectStore(SCOPES);
      const before = scopes.count();
      for (const store of [scopes, tx.objectStore(CHUNKS)])
        for (const range of ranges) store.delete(range);
      const after = scopes.count();
      return () => before.result > 0 && after.result === 0;
    });
    if (isEmptied) await this.deleteAllRows();
  }

  private async deleteAllRows() {
    await this.rows.close();
    await deleteIndexedDb(this.rows.name);
  }

  /** Lets go of the databases, so that a short use does not hold them open. */
  async close() {
    await Promise.all([this.queues.close(), this.rows.close()]);
  }

  // Allocate counters and persist intents in the same transaction, even across tabs.
  // Each owner gets a separate client ID because the server expects gapless counters.
  private async update(owner: Owner, change?: (queue: Queue) => void): Promise<Queue> {
    const key = [owner.userId, owner.organizationId];
    const last = JSON.stringify(key);
    const queue = await this.queues.run([QUEUES], "readwrite", (tx) => {
      const store = tx.objectStore(QUEUES);
      const request: IDBRequest<Queue | undefined> = store.get(key);
      let queue: Queue;
      request.onsuccess = () => {
        if (this.hasEnded()) return tx.abort();
        const known = this.lastQueues.get(last);
        // Made from this tab's copy when the browser cleared its storage. That copy can lack edits
        // of other tabs, so it gets another `storedId`, which tells them to put theirs back.
        queue = request.result
          ? restoreQueue(request.result)
          : {
              clientId: crypto.randomUUID(),
              counter: BigInt(0),
              edits: [],
              ...structuredClone(known),
              storedId: crypto.randomUUID(),
            };
        // The browser cleared its storage, and another tab has made a new queue since. The edits
        // that wait are only here. The server does not repeat one it already has.
        const isCleared =
          request.result !== undefined && known !== undefined && known.storedId !== queue.storedId;
        if (isCleared) putBack(queue, known);
        change?.(queue);
        if (change || isCleared || !request.result) store.put(queue, key);
      };
      return () => queue;
    });
    this.lastQueues.set(last, queue);
    return queue;
  }

  queue(owner: Owner) {
    return this.update(owner);
  }

  enqueue(owner: Owner, edit: Pending) {
    return this.update(owner, (queue) => {
      queue.counter += BigInt(1);
      // The person has seen that an earlier edit was refused, and this one takes its place.
      queue.rejected = queue.rejected?.filter((rejected) => !supersedes(edit, rejected));
      queue.edits.push({ ...edit, mutation: { ...edit.mutation, counter: queue.counter } });
    });
  }

  settle(owner: Owner, mutationId: string, outcome: Outcome) {
    return this.update(owner, (queue) => settleQueue(queue, mutationId, outcome));
  }

  /**
   * For a workspace that stopped using Harmonia: drops its rows, and turns edits that were never
   * sent into refused ones, so that their text can be shown.
   */
  async retire(owner: Owner): Promise<Queue> {
    await this.deleteRows([ownerRange(owner)]);
    return this.update(owner, (queue) => {
      const newest = Math.max(0, ...queue.edits.map((edit) => edit.createdAt ?? 0));
      if (queue.edits.length === 0 || Date.now() - newest < UNSENT_AFTER_MS) return;
      for (const edit of queue.edits) {
        if (editText(edit) === undefined) continue;
        queue.rejected = [
          ...(queue.rejected ?? []).filter((rejected) => !supersedes(edit, rejected)),
          { ...edit, rejection: create(RejectedSchema), isUnsent: true },
        ];
      }
      queue.edits = [];
      // The server expects one client's edits without a gap, so the next ones start afresh.
      queue.clientId = crypto.randomUUID();
      queue.counter = BigInt(0);
    });
  }

  dismiss(owner: Owner, mutationIds: readonly string[]) {
    return this.update(owner, (queue) => {
      queue.rejected = queue.rejected?.filter(
        ({ mutation }) => !mutationIds.includes(mutation.mutationId),
      );
    });
  }
}
