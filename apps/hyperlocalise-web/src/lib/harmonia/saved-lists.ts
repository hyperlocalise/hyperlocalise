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
import { hasIndexedDb } from "./browser-database";
import { ownerRange } from "./indexed-db-replica";
import type { Owner } from "./replica";
import { openSavedLists, SAVED_LISTS_DATABASE, SAVED_LISTS_STORE } from "./saved-lists-database";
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
    /** Lists of this kind kept per browser. The one saved longest ago goes first. */
    private readonly limit: number,
    /** Sets these lists apart from the others in the store. The editor's have no kind. */
    private readonly kind?: string,
  ) {}

  private open() {
    this.database ??= openSavedLists();
    return this.database;
  }

  private key(listId: string) {
    const { userId, organizationId } = this.owner;
    return [userId, organizationId, ...(this.kind ? [this.kind] : []), listId];
  }

  /** Whether a key is of a list of this kind, anyone's. */
  private isOfKind(key: IDBValidKey) {
    if (!Array.isArray(key)) return false;
    return this.kind ? key.length === 4 && key[2] === this.kind : key.length === 3;
  }

  async load(listId: string): Promise<Saved<List> | undefined> {
    try {
      const db = await this.open();
      return await new Promise((resolve, reject) => {
        const request = db
          .transaction(SAVED_LISTS_STORE)
          .objectStore(SAVED_LISTS_STORE)
          .get(this.key(listId));
        request.onsuccess = () => resolve(request.result as Saved<List> | undefined);
        request.onerror = () => reject(request.error);
      });
    } catch {
      this.close();
      return undefined;
    }
  }

  async save(listId: string, list: List) {
    // A read that was on its way must not bring back what signing out dropped.
    if (hasSignedOut()) return;
    await this.write((store) => {
      const record: Saved<List> = { ...list, savedAt: Date.now() };
      store.put(record, this.key(listId));
      const oldestFirst = store.index("savedAt").getAllKeys();
      oldestFirst.onsuccess = () => {
        const keys = oldestFirst.result.filter((key) => this.isOfKind(key));
        for (const key of keys.slice(0, Math.max(0, keys.length - this.limit))) store.delete(key);
      };
    });
  }

  /** Forgets a list the person may no longer read. */
  async remove(listId: string) {
    await this.write((store) => void store.delete(this.key(listId)));
  }

  /** Forgets every list of this person in this workspace, of every kind. */
  async clear() {
    if (await hasIndexedDb(SAVED_LISTS_DATABASE)) {
      await this.write((store) => void store.delete(ownerRange(this.owner)));
    }
  }

  private async write(change: (store: IDBObjectStore) => void) {
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SAVED_LISTS_STORE, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        change(tx.objectStore(SAVED_LISTS_STORE));
      });
    } catch {
      // The list still loads from the server. The browser can have cleared its storage, so the next
      // one opens the database again.
      this.close();
    }
  }

  private close() {
    void this.database?.then((db) => db.close()).catch(() => {});
    this.database = undefined;
  }
}
