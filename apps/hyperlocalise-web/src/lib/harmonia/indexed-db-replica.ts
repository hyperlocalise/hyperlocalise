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
  type Cache,
  type Owner,
  type Pending,
  type Queue,
  type Replica,
  scopeKey,
} from "./replica";

const CACHE = "translations";
const QUEUES = "queues";

export class IndexedDbReplica implements Replica {
  private readonly database: Promise<IDBDatabase>;

  constructor(name = "harmonia") {
    this.database = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(CACHE);
        request.result.createObjectStore(QUEUES);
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
      request.onsuccess = () => resolve(request.result ?? { cursor: "", rows: new Map() });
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
      queue.edits.push({ ...edit, mutation: { ...edit.mutation, counter: queue.counter } });
    });
  }

  settle(owner: Owner, mutationId: string, appliedVersion?: bigint) {
    return this.update(owner, (queue) => {
      const head = queue.edits[0];
      if (head?.mutation.mutationId !== mutationId) return;
      queue.edits.shift();
      const intent = head.mutation.intent;
      // Only advance edits based on our own successful save. A concurrent
      // writer must still produce a conflict, including after a reconnect.
      if (appliedVersion === undefined || intent.case !== "saveTranslation") return;
      for (const edit of queue.edits) {
        const next = edit.mutation.intent;
        if (
          scopeKey(edit.scope) === scopeKey(head.scope) &&
          next.case === "saveTranslation" &&
          next.value.keyId === intent.value.keyId &&
          edit.mutation.baseVersion === head.mutation.baseVersion
        ) {
          edit.mutation.baseVersion = appliedVersion;
        }
      }
    });
  }
}
