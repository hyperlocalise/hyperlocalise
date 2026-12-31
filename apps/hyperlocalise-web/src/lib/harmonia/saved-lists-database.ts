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
import { deleteIndexedDb, hasIndexedDb } from "./browser-database";
import { rowsOfOthers } from "./indexed-db-replica";
import type { Owner } from "./replica";

/** Where the browser keeps the lists that a person opened: the editor's, and what REST answered. */
export const SAVED_LISTS_DATABASE = "content-editor";
/**
 * Holds every kind of saved list. Another kind goes in here too, and not in a store of its own: that
 * needs a new version of the database, which a tab with an older build cannot open. Signing out there
 * would leave the lists in the browser.
 */
export const SAVED_LISTS_STORE = "queues";

/** Opens the database at the version it has, also when a newer version of the app changed it. */
export function openSavedLists(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SAVED_LISTS_DATABASE);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SAVED_LISTS_STORE).createIndex("savedAt", "savedAt");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

/**
 * Deletes the saved lists of everyone with their database, or drops those of everyone else from
 * every store there is: a tab that runs an older version of the app must clear what a newer one
 * saved. Every store has the owner first in its keys.
 */
export async function clearSavedLists(except?: Owner) {
  if (!(await hasIndexedDb(SAVED_LISTS_DATABASE))) return;
  // Firefox and Safari leave lists that are only cleared in their files.
  if (!except) return deleteIndexedDb(SAVED_LISTS_DATABASE);
  const db = await openSavedLists();
  try {
    const stores = [...db.objectStoreNames];
    if (stores.length === 0) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(stores, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      for (const name of stores) {
        const store = tx.objectStore(name);
        for (const range of rowsOfOthers(except)) store.delete(range);
      }
    });
  } finally {
    db.close();
  }
}
