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
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorSavedQueues } from "@/components/content-editor/project-file/live-sync/content-editor-saved-queues";

import type { Owner } from "./replica";
import { MAX_SAVED_ANSWERS, SavedAnswers } from "./saved-answers";
import { SAVED_LISTS_DATABASE, SAVED_LISTS_STORE } from "./saved-lists-database";

const alice: Owner = { userId: "alice", organizationId: "org" };

describe("saved lists", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("saves answers where a build that knows only the editor's lists clears them", async () => {
    await new SavedAnswers(alice).save("projects", { data: ["Website"] });
    // What such a build does on sign-out, after a rollback or in a tab that was never reloaded.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("content-editor", 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const tx = request.result.transaction("queues", "readwrite");
        tx.objectStore("queues").clear();
        tx.oncomplete = () => {
          request.result.close();
          resolve();
        };
      };
    });
    expect(await new SavedAnswers(alice).load("projects")).toBeUndefined();
  });

  it("saves lists in a database that a newer build changed", async () => {
    await new Promise<void>((resolve) => {
      const request = indexedDB.open(SAVED_LISTS_DATABASE, 2);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(SAVED_LISTS_STORE);
        store.createIndex("savedAt", "savedAt");
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    await new SavedAnswers(alice).save("projects", { data: ["Website"] });
    expect(await new SavedAnswers(alice).load("projects")).toMatchObject({ data: ["Website"] });
  });

  it("limits answers without pushing out the editor's lists", async () => {
    const list = { page: {} as never, targets: [] };
    await new ContentEditorSavedQueues(alice).save("list", list);
    const answers = new SavedAnswers(alice);
    // The time tells which one goes first.
    const now = vi.spyOn(Date, "now");
    for (let i = 0; i <= MAX_SAVED_ANSWERS; i++) {
      now.mockReturnValue(Number.MAX_SAFE_INTEGER - 1_000 + i);
      await answers.save(`answer-${i}`, { data: i });
    }
    now.mockRestore();
    expect(await answers.load("answer-0")).toBeUndefined();
    expect(await answers.load("answer-1")).toBeDefined();
    expect(await new ContentEditorSavedQueues(alice).load("list")).toBeDefined();
  });
});
