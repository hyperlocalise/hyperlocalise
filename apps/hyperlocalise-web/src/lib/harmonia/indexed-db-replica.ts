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

import { RejectedSchema } from "./gen/harmonia/v1/mutation_pb";
import {
  type Cache,
  type Outcome,
  type Owner,
  type Pending,
  type Queue,
  type Replica,
  changesSameCell,
  editText,
  emptyCache,
  isKeptWhenRefused,
  scopeKey,
  supersedes,
} from "./replica";
import { type Chunk, type Chunks, emptyChunks, readChunks, updateChunks } from "./scope-chunks";

export const HARMONIA_DATABASE = "harmonia";
const VERSION = 3;
/** One {@link Header} for each scope. Version 2 kept the scope's rows here too. */
const SCOPES = "scopes";
/** The scopes' rows, by scope, kind and index. */
const CHUNKS = "chunks";
const QUEUES = "queues";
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
};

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

/** Whether this browser has the database, without creating it. */
export async function hasIndexedDb(name: string) {
  if (typeof indexedDB === "undefined") return false;
  const known = await indexedDB.databases?.();
  return known?.some((database) => database.name === name) ?? true;
}

export class IndexedDbReplica implements Replica {
  private readonly database: Promise<IDBDatabase>;
  /**
   * What is stored of the caches this replica loaded or stored, by their `keys`: a new snapshot
   * has other maps, and is stored whole.
   */
  private readonly saved = new WeakMap<Cache["keys"], { revision: string; chunks: Chunks }>();

  constructor(name = HARMONIA_DATABASE) {
    this.database = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, VERSION);
      request.onupgradeneeded = ({ oldVersion }) => {
        const db = request.result;
        // Rows can be read again from the server, so an old cache is dropped, not converted.
        // Unsent edits exist nowhere else: the queue store is kept.
        if (db.objectStoreNames.contains("translations")) db.deleteObjectStore("translations");
        if (oldVersion < 3 && db.objectStoreNames.contains(SCOPES)) db.deleteObjectStore(SCOPES);
        for (const name of [SCOPES, CHUNKS])
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        if (!db.objectStoreNames.contains(QUEUES)) db.createObjectStore(QUEUES);
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  async load(owner: Owner, scope: Pending["scope"]): Promise<Cache> {
    const db = await this.database;
    const id = scopeId(owner, scope);
    return new Promise((resolve, reject) => {
      const tx = db.transaction([SCOPES, CHUNKS]);
      const header: IDBRequest<Header | undefined> = tx.objectStore(SCOPES).get(id);
      const stored: IDBRequest<Chunk[]> = tx.objectStore(CHUNKS).getAll(scopeRange(id));
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        if (!header.result) return resolve(emptyCache());
        const { cursor, revision } = header.result;
        const { cache, chunks } = readChunks(cursor, stored.result);
        this.saved.set(cache.keys, { revision, chunks });
        resolve(cache);
      };
    });
  }

  /**
   * Writes only the chunks that changed since this replica loaded or stored the cache.
   *
   * The rows must never be older than the cursor they are stored with, or a change would be missed
   * for good. Two tabs that each wrote their own chunks could do that. So a tab that finds a save
   * of another one leaves the scope to it for a while, and then stores all of its rows. What is
   * stored can be behind this tab until then, which its cursor says.
   */
  async store(owner: Owner, scope: Pending["scope"], cache: Cache): Promise<void> {
    const db = await this.database;
    const id = scopeId(owner, scope);
    return new Promise((resolve, reject) => {
      const tx = db.transaction([SCOPES, CHUNKS], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => {
        // Nothing was written, so the next store writes everything.
        this.saved.delete(cache.keys);
        reject(tx.error);
      };
      const scopes = tx.objectStore(SCOPES);
      const stored = tx.objectStore(CHUNKS);
      const request: IDBRequest<Header | undefined> = scopes.get(id);
      request.onsuccess = () => {
        const header = request.result;
        const saved = this.saved.get(cache.keys);
        const isOwnSave = saved !== undefined && saved.revision === header?.revision;
        if (saved && header && !isOwnSave) {
          if (Math.abs(Date.now() - header.savedAt) < SAVED_BY_ONE_TAB_MS) return;
        }
        const chunks = isOwnSave ? saved.chunks : emptyChunks();
        if (!isOwnSave) stored.delete(scopeRange(id));
        for (const chunk of updateChunks(chunks, cache)) {
          const chunkId = [...id, chunk.kind, chunk.index];
          if (chunk.rows.length) stored.put(chunk, chunkId);
          else stored.delete(chunkId);
        }
        const revision = crypto.randomUUID();
        const next: Header = { cursor: cache.cursor, revision, savedAt: Date.now() };
        scopes.put(next, id);
        this.saved.set(cache.keys, { revision, chunks });
      };
    });
  }

  async remove(owner: Owner, scope: Pending["scope"]): Promise<void> {
    await this.deleteRows([scopeRange(scopeId(owner, scope))]);
  }

  /** Drops the saved rows of everyone, or of everyone else. Unsent edits stay: they are nowhere else. */
  async clearRows(except?: Owner): Promise<void> {
    await this.deleteRows(except && rowsOfOthers(except));
  }

  /** Deletes the scopes in these ranges, or all of them. */
  private async deleteRows(ranges?: IDBKeyRange[]): Promise<void> {
    const db = await this.database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction([SCOPES, CHUNKS], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      for (const store of [tx.objectStore(SCOPES), tx.objectStore(CHUNKS)]) {
        if (!ranges) store.clear();
        else for (const range of ranges) store.delete(range);
      }
    });
  }

  /** Lets go of the database, so that a short use does not hold it open. */
  async close() {
    (await this.database).close();
  }

  // Allocate counters and persist intents in the same transaction, even across tabs.
  // Each owner gets a separate client ID because the server expects gapless counters.
  private async update(owner: Owner, change?: (queue: Queue) => void): Promise<Queue> {
    const db = await this.database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(QUEUES, "readwrite");
      const store = tx.objectStore(QUEUES);
      const key = [owner.userId, owner.organizationId];
      const request = store.get(key);
      tx.onabort = () => reject(tx.error);
      request.onsuccess = () => {
        const queue: Queue = request.result ?? {
          clientId: crypto.randomUUID(),
          counter: BigInt(0),
          edits: [],
        };
        change?.(queue);
        if (change || !request.result) store.put(queue, key);
        tx.oncomplete = () => resolve(queue);
      };
    });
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
    return this.update(owner, (queue) => {
      const head = queue.edits[0];
      if (head?.mutation.mutationId !== mutationId) return;
      queue.edits.shift();
      if ("rejection" in outcome) {
        if (!isKeptWhenRefused(head)) return;
        queue.rejected = [
          ...(queue.rejected ?? []).filter((rejected) => !supersedes(head, rejected)),
          { ...head, rejection: outcome.rejection },
        ];
        return;
      }
      // Only advance edits based on our own successful edit, such as an approval of the text just
      // saved. A concurrent writer must still produce a conflict, including after a reconnect.
      for (const edit of queue.edits) {
        if (changesSameCell(edit, head) && edit.mutation.baseVersion === head.mutation.baseVersion)
          edit.mutation.baseVersion = outcome.version;
      }
    });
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
