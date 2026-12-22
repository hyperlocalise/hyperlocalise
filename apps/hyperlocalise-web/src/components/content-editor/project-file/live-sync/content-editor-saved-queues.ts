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
import type { ProjectFileCatTargetRow } from "@/api/routes/project/project.schema";
import { hasIndexedDb, ownerRange } from "@/lib/harmonia/indexed-db-replica";
import type { Owner } from "@/lib/harmonia/replica";

import type { ProjectFileContentEditorQueuePage } from "../project-file-content-editor-api";

/** Lists kept per browser. The least recently opened goes first. */
export const MAX_SAVED_QUEUES = 40;

const DATABASE = "content-editor";
const STORE = "queues";

/** The first page of a list as it last loaded, with its rows' translations and QA. */
export type ContentEditorSavedQueue = {
  page: ProjectFileContentEditorQueuePage;
  targets: readonly ProjectFileCatTargetRow[];
};

type SavedQueueRecord = ContentEditorSavedQueue & { savedAt: number };

/**
 * Keeps the first page of each list a person opened, so opening it again shows its strings while
 * the current ones load. Saving is best effort: a browser that refuses storage reads as before.
 */
export class ContentEditorSavedQueues {
  private database: Promise<IDBDatabase> | undefined;

  constructor(private readonly owner: Owner) {}

  private open() {
    this.database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE).createIndex("savedAt", "savedAt");
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
    });
    return this.database;
  }

  private key(queueId: string) {
    return [this.owner.userId, this.owner.organizationId, queueId];
  }

  async load(queueId: string): Promise<ContentEditorSavedQueue | undefined> {
    try {
      const db = await this.open();
      return await new Promise((resolve, reject) => {
        const request = db.transaction(STORE).objectStore(STORE).get(this.key(queueId));
        request.onsuccess = () => resolve(request.result as SavedQueueRecord | undefined);
        request.onerror = () => reject(request.error);
      });
    } catch {
      return undefined;
    }
  }

  async save(queueId: string, queue: ContentEditorSavedQueue) {
    await this.write((store) => {
      const record: SavedQueueRecord = { ...queue, savedAt: Date.now() };
      store.put(record, this.key(queueId));
      const count = store.count();
      count.onsuccess = () => {
        let extra = count.result - MAX_SAVED_QUEUES;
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
  async remove(queueId: string) {
    await this.write((store) => void store.delete(this.key(queueId)));
  }

  /** Forgets every list of this person in this workspace. */
  async clear() {
    if (await hasIndexedDb(DATABASE)) {
      await this.write((store) => void store.delete(ownerRange(this.owner)));
    }
  }

  private async write(change: (store: IDBObjectStore) => void) {
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        change(tx.objectStore(STORE));
      });
    } catch {
      // The list still loads from the server.
    }
  }
}
