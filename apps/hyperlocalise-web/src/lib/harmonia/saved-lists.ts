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
import { hasIndexedDb, ownerRange } from "./indexed-db-replica";
import type { Owner } from "./replica";
import { openSavedLists, SAVED_LISTS_DATABASE } from "./saved-lists-database";
import { hasSignedOut } from "./saved-rows";

/** A list with when it was saved, in milliseconds since 1970. */
export type Saved<List> = List & { savedAt: number };

/**
 * One person's lists in one workspace, kept in the browser so that opening one again shows it while
 * the current one loads. Saving is best effort: a browser that refuses storage reads as before.
 */
export class SavedLists<List extends object> {
  private database: Promise<IDBDatabase> | undefined;

  constructor(
    private readonly owner: Owner,
    private readonly store: string,
    /** Lists kept per browser. The one saved longest ago goes first. */
    private readonly limit: number,
  ) {}

  private open() {
    this.database ??= openSavedLists();
    return this.database;
  }

  private key(listId: string) {
    return [this.owner.userId, this.owner.organizationId, listId];
  }

  async load(listId: string): Promise<Saved<List> | undefined> {
    try {
      const db = await this.open();
      return await new Promise((resolve, reject) => {
        const request = db.transaction(this.store).objectStore(this.store).get(this.key(listId));
        request.onsuccess = () => resolve(request.result as Saved<List> | undefined);
        request.onerror = () => reject(request.error);
      });
    } catch {
      return undefined;
    }
  }

  async save(listId: string, list: List) {
    // A read that was on its way must not bring back what signing out dropped.
    if (hasSignedOut()) return;
    await this.write((store) => {
      const record: Saved<List> = { ...list, savedAt: Date.now() };
      store.put(record, this.key(listId));
      const count = store.count();
      count.onsuccess = () => {
        let extra = count.result - this.limit;
        if (extra <= 0) return;
        const oldest = store.index("savedAt").openCursor();
        oldest.onsuccess = () => {
          const cursor = oldest.result;
          if (!cursor || extra-- <= 0) return;
          cursor.delete();
          cursor.continue();
        };
      };
    });
  }

  /** Forgets a list the person may no longer read. */
  async remove(listId: string) {
    await this.write((store) => void store.delete(this.key(listId)));
  }

  /** Forgets every list of this person in this workspace. */
  async clear() {
    if (await hasIndexedDb(SAVED_LISTS_DATABASE)) {
      await this.write((store) => void store.delete(ownerRange(this.owner)));
    }
  }

  private async write(change: (store: IDBObjectStore) => void) {
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.store, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        change(tx.objectStore(this.store));
      });
    } catch {
      // The list still loads from the server.
    }
  }
}
