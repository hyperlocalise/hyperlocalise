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
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorSavedQueues } from "@/components/content-editor/project-file/live-sync/content-editor-saved-queues";

import { ScopeSchema } from "./gen/harmonia/v1/subscribe_pb";
import { IndexedDbReplica } from "./indexed-db-replica";
import { emptyCache, pendingEdit, type Owner } from "./replica";
import { SAVED_LISTS_DATABASE } from "./saved-lists-database";
import {
  clearSavedRows,
  clearSavedRowsForSignOut,
  onSignOut,
  SIGN_OUT_WAIT_MS,
} from "./saved-rows";

const alice: Owner = { userId: "alice", organizationId: "org" };
const aliceElsewhere: Owner = { userId: "alice", organizationId: "zoo" };
const bob: Owner = { userId: "bob", organizationId: "org" };
const scope = (organizationId: string) =>
  create(ScopeSchema, {
    organizationId,
    projectId: "p",
    branch: "main",
    fileId: "f",
    locale: "fr",
  });

describe("saved rows", () => {
  let replica: IndexedDbReplica;
  const save = (owner: Owner) =>
    replica.store(owner, scope(owner.organizationId), { ...emptyCache(), cursor: "seen" });
  const isSaved = async (owner: Owner) =>
    (await replica.load(owner, scope(owner.organizationId))).cursor === "seen";

  beforeEach(async () => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
    replica = new IndexedDbReplica();
    for (const owner of [alice, aliceElsewhere, bob]) await save(owner);
  });
  afterEach(async () => {
    await replica.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("keeps only what this person saved in this workspace", async () => {
    await clearSavedRows(alice);
    expect(await Promise.all([alice, aliceElsewhere, bob].map(isSaved))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("drops the saved lists too, and saves no more of them", async () => {
    const load = async (owner: Owner) =>
      Boolean(await new ContentEditorSavedQueues(owner).load("list"));
    const list = { page: {} as never, targets: [] };
    for (const owner of [alice, aliceElsewhere, bob])
      await new ContentEditorSavedQueues(owner).save("list", list);
    await clearSavedRows(alice);
    expect(await Promise.all([alice, aliceElsewhere, bob].map(load))).toEqual([true, false, false]);
    await clearSavedRowsForSignOut();
    expect(await load(alice)).toBe(false);
    await new ContentEditorSavedQueues(alice).save("list", list);
    expect(await load(alice)).toBe(false);
  });

  it("drops the lists that a newer version of the app saved", async () => {
    const open = () =>
      new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(SAVED_LISTS_DATABASE, 99);
        request.onupgradeneeded = () => request.result.createObjectStore("later");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const keys = (db: IDBDatabase) =>
      new Promise((resolve) => {
        const request = db.transaction("later").objectStore("later").getAllKeys();
        request.onsuccess = () => resolve(request.result);
      });
    const db = await open();
    // As every tab does, so that another one can delete the database.
    db.onversionchange = () => db.close();
    const store = db.transaction("later", "readwrite").objectStore("later");
    for (const { userId, organizationId } of [alice, bob])
      store.put({}, [userId, organizationId, "list"]);
    await clearSavedRows(alice);
    expect(await keys(db)).toEqual([["alice", "org", "list"]]);
    await clearSavedRows();
    const databases = await indexedDB.databases();
    expect(databases.map(({ name }) => name)).not.toContain(SAVED_LISTS_DATABASE);
  });

  it("drops all rows on sign-out and keeps edits that were not sent", async () => {
    const intent = {
      case: "saveTranslation",
      value: { keyId: "a", locale: "fr", text: "Salut", approve: false },
    } as const;
    await replica.enqueue(alice, pendingEdit(scope("org"), intent as never));
    const ended = vi.fn();
    const stop = onSignOut(ended);
    await clearSavedRowsForSignOut();
    stop();
    expect(ended).toHaveBeenCalled();
    expect(await Promise.all([alice, aliceElsewhere, bob].map(isSaved))).toEqual([
      false,
      false,
      false,
    ]);
    expect((await replica.queue(alice)).edits).toHaveLength(1);
  });

  it("deletes the rows' database on sign-out, and when only someone else's rows were in it", async () => {
    const databases = async () => (await indexedDB.databases()).map(({ name }) => name);
    await replica.queue(alice);
    expect(await databases()).toContain("harmonia-rows");
    await clearSavedRowsForSignOut();
    expect(await databases()).toEqual(["harmonia"]);
    await save(bob);
    await clearSavedRows(alice);
    expect(await databases()).toEqual(["harmonia"]);
  });

  it("does not hold up signing out when the browser does not answer", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("indexedDB", { databases: () => new Promise(() => {}) });
    const done = vi.fn();
    void clearSavedRowsForSignOut().then(done);
    await vi.advanceTimersByTimeAsync(SIGN_OUT_WAIT_MS);
    expect(done).toHaveBeenCalled();
  });

  it("does not create the database in a browser that never used it", async () => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    await clearSavedRows();
    expect(await indexedDB.databases()).toEqual([]);
  });
});
