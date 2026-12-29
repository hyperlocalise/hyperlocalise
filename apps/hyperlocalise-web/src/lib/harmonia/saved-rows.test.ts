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

import { RejectedSchema } from "./gen/harmonia/v1/mutation_pb";
import { ScopeSchema } from "./gen/harmonia/v1/subscribe_pb";
import { HARMONIA_DATABASE, IndexedDbReplica } from "./indexed-db-replica";
import { emptyCache, pendingEdit, type Owner } from "./replica";
import { SAVED_LISTS_DATABASE } from "./saved-lists-database";
import {
  clearSavedDataForSignOut,
  clearSavedEdits,
  clearSavedRows,
  hasSavedEdits,
  onSignOut,
  SIGN_OUT_NEWS_MS,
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
    await clearSavedDataForSignOut();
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

  it("drops all rows on sign-out, here and in other tabs", async () => {
    const ended = vi.fn();
    const stop = onSignOut(ended);
    await clearSavedDataForSignOut();
    stop();
    expect(ended).toHaveBeenCalled();
    expect(await Promise.all([alice, aliceElsewhere, bob].map(isSaved))).toEqual([
      false,
      false,
      false,
    ]);
  });

  describe("edits", () => {
    const edit = (owner: Owner, text: string) =>
      pendingEdit(scope(owner.organizationId), {
        case: "saveTranslation",
        value: { keyId: text, locale: "fr", text },
      });
    /** Leaves one edit that waits, and one refused because Carol was first. */
    const leaveEdits = async (owner: Owner) => {
      const refused = edit(owner, "Salut");
      await replica.enqueue(owner, refused);
      const rejection = create(RejectedSchema, { changedByName: "Carol" });
      await replica.settle(owner, refused.mutation.mutationId, { rejection });
      await replica.enqueue(owner, edit(owner, "Bonsoir"));
    };
    /** How many edits wait and were refused, as a page that opens now reads them. */
    const left = async (owner: Owner) => {
      const { edits, rejected = [] } = await new IndexedDbReplica().queue(owner);
      return [edits.length, rejected.length];
    };
    const databases = async () => (await indexedDB.databases()).map(({ name }) => name);

    it("drops those that wait or were refused on sign-out, in every workspace", async () => {
      await leaveEdits(alice);
      await leaveEdits(aliceElsewhere);
      expect(await hasSavedEdits()).toBe(true);
      await clearSavedDataForSignOut();
      expect(await databases()).not.toContain("harmonia");
      expect(await hasSavedEdits()).toBe(false);
      expect(await left(alice)).toEqual([0, 0]);
      expect(await left(aliceElsewhere)).toEqual([0, 0]);
    });

    it("does not bring them back with an answer that comes while signing out", async () => {
      let isOver = false;
      const open = new IndexedDbReplica(HARMONIA_DATABASE, { hasEnded: () => isOver });
      const sent = edit(alice, "Salut");
      await open.enqueue(alice, sent);
      isOver = true;
      await clearSavedDataForSignOut();
      const rejection = create(RejectedSchema, { changedByName: "Carol" });
      await expect(
        open.settle(alice, sent.mutation.mutationId, { rejection }),
      ).rejects.toBeDefined();
      expect(await hasSavedEdits()).toBe(false);
    });

    it("drops someone else's when a person opens the app, and keeps their own", async () => {
      for (const owner of [alice, aliceElsewhere, bob]) await leaveEdits(owner);
      await clearSavedEdits(alice);
      expect(await left(alice)).toEqual([1, 1]);
      expect(await left(aliceElsewhere)).toEqual([1, 1]);
      expect(await left(bob)).toEqual([0, 0]);
    });

    it("drops what another tab stored when it hears of the sign-out, unless that is long ago", async () => {
      const stop = onSignOut(() => {});
      const channel = new BroadcastChannel("harmonia-sign-out");
      await leaveEdits(alice);
      channel.postMessage(Date.now() - SIGN_OUT_NEWS_MS);
      await vi.waitFor(async () => expect(await isSaved(alice)).toBe(false));
      expect(await hasSavedEdits()).toBe(true);
      channel.postMessage(Date.now());
      await vi.waitFor(async () => expect(await hasSavedEdits()).toBe(false));
      channel.close();
      stop();
    });

    it("knows of none in a browser without them, and does not create the database", async () => {
      expect(await hasSavedEdits()).toBe(false);
      expect(await databases()).not.toContain("harmonia");
      await replica.queue(alice);
      expect(await hasSavedEdits()).toBe(false);
    });
  });

  it("deletes the rows' database with the last rows, also when only someone else's rows were in it", async () => {
    const databases = async () => (await indexedDB.databases()).map(({ name }) => name);
    await replica.queue(alice);
    expect(await databases()).toContain("harmonia-rows");
    await clearSavedRows();
    expect(await databases()).toEqual(["harmonia"]);
    await save(bob);
    await clearSavedRows(alice);
    expect(await databases()).toEqual(["harmonia"]);
  });

  it("does not hold up signing out when the browser does not answer", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("indexedDB", { databases: () => new Promise(() => {}) });
    const done = vi.fn();
    void clearSavedDataForSignOut().then(done);
    await vi.advanceTimersByTimeAsync(SIGN_OUT_WAIT_MS);
    expect(done).toHaveBeenCalled();
  });

  it("does not create the database in a browser that never used it", async () => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    await clearSavedRows();
    expect(await indexedDB.databases()).toEqual([]);
  });
});
