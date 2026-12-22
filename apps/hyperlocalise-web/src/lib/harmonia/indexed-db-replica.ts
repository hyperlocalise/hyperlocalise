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
  editText,
  emptyCache,
  ownText,
  savesSameCell,
  scopeKey,
} from "./replica";

export const HARMONIA_DATABASE = "harmonia";
const VERSION = 2;
/** Rows by scope. Version 1 kept translations alone here, under "translations". */
const CACHE = "scopes";
const QUEUES = "queues";
/** Another tab can still be sending an edit younger than this. */
export const UNSENT_AFTER_MS = 60_000;

/** Every key that starts with this person in this workspace. */
export const ownerRange = ({ userId, organizationId }: Owner) =>
  IDBKeyRange.bound([userId, organizationId], [userId, organizationId, []]);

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

  constructor(name = HARMONIA_DATABASE) {
    this.database = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        // Rows can be read again from the server, so an old cache is dropped, not converted.
        // Unsent edits exist nowhere else: the queue store is kept.
        if (db.objectStoreNames.contains("translations")) db.deleteObjectStore("translations");
        if (!db.objectStoreNames.contains(CACHE)) db.createObjectStore(CACHE);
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
    return new Promise((resolve, reject) => {
      const request = db
        .transaction(CACHE)
        .objectStore(CACHE)
        .get([owner.userId, owner.organizationId, scopeKey(scope)]);
      request.onsuccess = () => resolve(request.result ?? emptyCache());
      request.onerror = () => reject(request.error);
    });
  }

  async store(owner: Owner, scope: Pending["scope"], cache: Cache): Promise<void> {
    const db = await this.database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore(CACHE).put(cache, [owner.userId, owner.organizationId, scopeKey(scope)]);
    });
  }

  async remove(owner: Owner, scope: Pending["scope"]): Promise<void> {
    const db = await this.database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore(CACHE).delete([owner.userId, owner.organizationId, scopeKey(scope)]);
    });
  }

  /** Drops the saved rows of everyone, or of everyone else. Unsent edits stay: they are nowhere else. */
  async clearRows(except?: Owner): Promise<void> {
    const db = await this.database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore(CACHE);
      if (!except) store.clear();
      else for (const range of rowsOfOthers(except)) store.delete(range);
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
      // The person has seen that an earlier save was refused, and this one takes its place.
      queue.rejected = queue.rejected?.filter((rejected) => !savesSameCell(rejected, edit));
      queue.edits.push({ ...edit, mutation: { ...edit.mutation, counter: queue.counter } });
    });
  }

  settle(owner: Owner, mutationId: string, outcome: Outcome) {
    return this.update(owner, (queue) => {
      const head = queue.edits[0];
      if (head?.mutation.mutationId !== mutationId) return;
      queue.edits.shift();
      if ("rejection" in outcome) {
        if (ownText(head) === undefined) return;
        queue.rejected = [
          ...(queue.rejected ?? []).filter((rejected) => !savesSameCell(rejected, head)),
          { ...head, rejection: outcome.rejection },
        ];
        return;
      }
      // Only advance edits based on our own successful save. A concurrent
      // writer must still produce a conflict, including after a reconnect.
      for (const edit of queue.edits) {
        if (savesSameCell(edit, head) && edit.mutation.baseVersion === head.mutation.baseVersion)
          edit.mutation.baseVersion = outcome.version;
      }
    });
  }

  /**
   * For a workspace that stopped using Harmonia: drops its rows, and turns edits that were never
   * sent into refused ones, so that their text can be shown.
   */
  async retire(owner: Owner): Promise<Queue> {
    const db = await this.database;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore(CACHE).delete(ownerRange(owner));
    });
    return this.update(owner, (queue) => {
      const newest = Math.max(0, ...queue.edits.map((edit) => edit.createdAt ?? 0));
      if (queue.edits.length === 0 || Date.now() - newest < UNSENT_AFTER_MS) return;
      for (const edit of queue.edits) {
        if (editText(edit) === undefined) continue;
        queue.rejected = [
          ...(queue.rejected ?? []).filter((rejected) => !savesSameCell(rejected, edit)),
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
