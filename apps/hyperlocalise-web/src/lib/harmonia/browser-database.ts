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
/** Whether this browser has the database, without creating it. */
export async function hasIndexedDb(name: string) {
  if (typeof indexedDB === "undefined") return false;
  const known = await indexedDB.databases?.();
  return known?.some((database) => database.name === name) ?? true;
}

/** Deletes the database with everything in it. Other tabs let go of it by themselves. */
export function deleteIndexedDb(name: string) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function transact<T>(
  db: IDBDatabase,
  stores: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => () => T,
) {
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const result = work(tx);
    tx.oncomplete = () => resolve(result());
    tx.onabort = () => reject(tx.error ?? new DOMException("Aborted", "AbortError"));
  });
}

function isOpen(db: IDBDatabase, stores: string[]) {
  try {
    db.transaction(stores);
    return true;
  } catch {
    return false;
  }
}

/**
 * A database that is opened on first use, and again after the browser or another tab closed or
 * deleted it. A person can clear the browser's storage while the app is open.
 */
export class BrowserDatabase {
  private opened: Promise<IDBDatabase> | undefined;

  constructor(
    readonly name: string,
    private readonly version: number,
    private readonly upgrade: (db: IDBDatabase, oldVersion: number) => void,
  ) {}

  /**
   * Does the work in one transaction, and resolves with what the function it returns says once that
   * is stored. The work runs again when the database was gone, so it must not change anything else.
   */
  async run<T>(
    stores: string[],
    mode: IDBTransactionMode,
    work: (tx: IDBTransaction) => () => T,
  ): Promise<T> {
    const db = await this.open();
    try {
      return await transact(db, stores, mode, work);
    } catch (error) {
      if (isOpen(db, stores)) throw error;
      this.opened = undefined;
      return transact(await this.open(), stores, mode, work);
    }
  }

  /** Lets go of the database until it is used again. */
  async close() {
    const { opened } = this;
    this.opened = undefined;
    // One that could not be opened has nothing to let go of.
    (await opened?.catch(() => undefined))?.close();
  }

  private open() {
    if (this.opened) return this.opened;
    const opened = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.name, this.version);
      request.onupgradeneeded = ({ oldVersion }) => this.upgrade(request.result, oldVersion);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const forget = () => {
          if (this.opened === opened) this.opened = undefined;
        };
        db.onversionchange = () => {
          db.close();
          forget();
        };
        db.onclose = forget;
        resolve(db);
      };
    });
    this.opened = opened;
    // A browser that refused once is asked again the next time.
    opened.catch(() => {
      if (this.opened === opened) this.opened = undefined;
    });
    return opened;
  }
}
