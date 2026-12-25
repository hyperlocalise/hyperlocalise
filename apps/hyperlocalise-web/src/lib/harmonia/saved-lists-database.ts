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
import { hasIndexedDb, rowsOfOthers } from "./indexed-db-replica";
import type { Owner } from "./replica";

/** Where the editor keeps the first page of the lists a person opened. */
export const SAVED_LISTS_DATABASE = "content-editor";
export const SAVED_LISTS_STORE = "queues";
/** What REST last answered for the lists outside the editor. */
export const SAVED_ANSWERS_STORE = "answers";
const STORES = [SAVED_LISTS_STORE, SAVED_ANSWERS_STORE];

export function openSavedLists(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SAVED_LISTS_DATABASE, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of STORES)
        if (!db.objectStoreNames.contains(name))
          db.createObjectStore(name).createIndex("savedAt", "savedAt");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

/** Drops the saved lists of everyone, or of everyone else. */
export async function clearSavedLists(except?: Owner) {
  if (!(await hasIndexedDb(SAVED_LISTS_DATABASE))) return;
  const db = await openSavedLists();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORES, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      for (const name of STORES) {
        const store = tx.objectStore(name);
        if (!except) store.clear();
        else for (const range of rowsOfOthers(except)) store.delete(range);
      }
    });
  } finally {
    db.close();
  }
}
