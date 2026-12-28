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
import { IDBFactory, IDBKeyRange, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { KeySchema, TranslationSchema } from "./gen/harmonia/v1/entities_pb";
import { RejectedSchema } from "./gen/harmonia/v1/mutation_pb";
import { ScopeKind, ScopeSchema } from "./gen/harmonia/v1/subscribe_pb";
import { IndexedDbReplica, SAVED_BY_ONE_TAB_MS } from "./indexed-db-replica";
import {
  CACHE_KINDS,
  type Cache,
  emptyCache,
  isWholeFileKey,
  pendingEdit,
  scopeKey,
} from "./replica";
import { CHUNK_ROWS, chunkBytes } from "./scope-chunks";

const owner = { userId: "alice", organizationId: "org" };
const scope = create(ScopeSchema, {
  organizationId: "org",
  projectId: "p",
  branch: "main",
  fileId: "f",
  locale: "fr",
});
const key = (id: string, version = 1) =>
  create(KeySchema, { id, name: id, version: BigInt(version) });
const translation = (keyId: string, text: string) =>
  create(TranslationSchema, { id: `t-${keyId}`, keyId, text });
const names = (size: number) => Array.from({ length: size }, (_, n) => `key-${n}`);

function file(ids: string[], cursor = "c1"): Cache {
  const cache = emptyCache(cursor);
  for (const id of ids) {
    cache.keys.set(id, key(id));
    cache.rows.set(id, translation(id, "Bonjour"));
  }
  return cache;
}

describe("IndexedDbReplica", () => {
  let replica: IndexedDbReplica;
  const stored = () => new IndexedDbReplica().load(owner, scope);
  /** The chunks that `work` writes, as kind and index. */
  async function writes(work: () => Promise<void>) {
    const put = vi.spyOn(IDBObjectStore.prototype, "put");
    await work();
    const ids = put.mock.calls.map(([, id]) => (id as unknown[]).slice(3));
    put.mockRestore();
    return ids.filter((id) => id.length > 0);
  }

  beforeEach(() => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
    replica = new IndexedDbReplica();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("writes only the chunk a change is in, also after the file was loaded", async () => {
    const ids = names(CHUNK_ROWS * 2 + 1);
    const first = await writes(() => replica.store(owner, scope, file(ids)));
    expect(first).toHaveLength(6);

    const later = new IndexedDbReplica();
    const cache = await later.load(owner, scope);
    cache.rows.set(ids[CHUNK_ROWS], translation(ids[CHUNK_ROWS], "Salut"));
    cache.cursor = "c2";
    expect(await writes(() => later.store(owner, scope, cache))).toEqual([["rows", 1]]);
    const { cursor, rows } = await stored();
    expect([cursor, rows.size, rows.get(ids[CHUNK_ROWS])?.text]).toEqual([
      "c2",
      ids.length,
      "Salut",
    ]);
  });

  it("keeps the order of strings through deletes and inserts", async () => {
    const ids = names(CHUNK_ROWS * 2 + 1);
    const cache = file(ids);
    await replica.store(owner, scope, cache);
    // The whole first chunk, and one string of the second.
    for (const id of ids.slice(0, CHUNK_ROWS + 1)) cache.keys.delete(id);
    cache.keys.set("new", key("new"));
    await replica.store(owner, scope, cache);
    const reopened = await stored();
    expect([...reopened.keys.keys()]).toEqual([...cache.keys.keys()]);

    const later = new IndexedDbReplica();
    const loaded = await later.load(owner, scope);
    loaded.keys.set("newer", key("newer"));
    await later.store(owner, scope, loaded);
    expect([...(await stored()).keys.keys()]).toEqual([...cache.keys.keys(), "newer"]);
  });

  it("replaces every row with those of a new snapshot", async () => {
    await replica.store(owner, scope, file(names(CHUNK_ROWS * 2)));
    await replica.store(owner, scope, file(["only"], "c2"));
    const { cursor, keys, rows } = await stored();
    expect([cursor, [...keys.keys()], [...rows.keys()]]).toEqual(["c2", ["only"], ["only"]]);
  });

  it("never mixes the rows of two tabs", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const ids = names(CHUNK_ROWS + 1);
    await replica.store(owner, scope, file(ids));
    const other = new IndexedDbReplica();
    const [here, there] = [await replica.load(owner, scope), await other.load(owner, scope)];

    here.rows.set(ids[0], translation(ids[0], "Salut"));
    here.cursor = "c2";
    await replica.store(owner, scope, here);
    // The other tab is ahead, but it has not saved the change to the first string.
    there.rows.set(ids[0], translation(ids[0], "Salut"));
    there.rows.set(ids[CHUNK_ROWS], translation(ids[CHUNK_ROWS], "Coucou"));
    there.cursor = "c3";
    expect(await writes(() => other.store(owner, scope, there))).toEqual([]);
    expect((await stored()).cursor).toBe("c2");

    vi.setSystemTime(Date.now() + SAVED_BY_ONE_TAB_MS);
    await other.store(owner, scope, there);
    const { cursor, rows } = await stored();
    expect([cursor, rows.get(ids[0])?.text, rows.get(ids[CHUNK_ROWS])?.text]).toEqual([
      "c3",
      "Salut",
      "Coucou",
    ]);
    // Now the first tab leaves it to the other one.
    expect(await writes(() => replica.store(owner, scope, here))).toEqual([]);
  });

  it("stores the whole file again after its rows were dropped", async () => {
    const cache = file(["a", "b"]);
    await replica.store(owner, scope, cache);
    await replica.remove(owner, scope);
    expect((await stored()).cursor).toBe("");
    await replica.store(owner, scope, cache);
    expect((await stored()).keys.size).toBe(2);
  });

  it("keeps the scopes of one project apart, and a file's rows where they were", async () => {
    expect(scopeKey(scope)).toBe('["org","p","main","f","fr"]');
    // As a scope that was stored before kinds existed.
    expect(scopeKey({ ...scope, kind: undefined! })).toBe(scopeKey(scope));
    const ofProject = (kind: ScopeKind) =>
      create(ScopeSchema, { organizationId: "org", projectId: "p", kind });
    const status = ofProject(ScopeKind.PROJECT_STATUS);
    const queries = ofProject(ScopeKind.PROJECT_QUERIES);
    await replica.store(owner, status, file(["a"], "c1"));
    await replica.store(owner, queries, file(["b", "c"], "c2"));
    await replica.remove(owner, status);
    expect((await replica.load(owner, status)).cursor).toBe("");
    expect([...(await replica.load(owner, queries)).keys.keys()]).toEqual(["b", "c"]);
  });

  it("drops the rows of the format before, and keeps the queue", async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("harmonia-old", 2);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => {
        const id = [owner.userId, owner.organizationId];
        request.result.createObjectStore("scopes").put(file(["a"]), [...id, "scope"]);
        const queue = { clientId: "device", counter: BigInt(1), edits: [] };
        request.result.createObjectStore("queues").put(queue, id);
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    const upgraded = new IndexedDbReplica("harmonia-old");
    expect((await upgraded.load(owner, scope)).keys.size).toBe(0);
    expect((await upgraded.queue(owner)).clientId).toBe("device");
  });

  it("goes on after the browser cleared its storage, with the edits that wait", async () => {
    const intent = { case: "saveTranslation", value: { keyId: "a", locale: "fr", text: "Salut" } };
    const cache = file(["a", "b"]);
    await replica.store(owner, scope, cache);
    const { clientId } = await replica.enqueue(owner, pendingEdit(scope, intent as never));
    for (const { name } of await indexedDB.databases()) {
      await new Promise((resolve) => (indexedDB.deleteDatabase(name!).onsuccess = resolve));
    }
    const queue = await replica.enqueue(owner, pendingEdit(scope, intent as never));
    expect([queue.clientId, queue.counter, queue.edits.length]).toEqual([clientId, BigInt(2), 2]);
    expect((await new IndexedDbReplica().queue(owner)).edits).toHaveLength(2);

    cache.rows.set("a", translation("a", "Salut"));
    await replica.store(owner, scope, cache);
    expect((await stored()).keys.size).toBe(2);
  });

  it("keeps the edits that wait when another tab made the queue again first", async () => {
    const value = { keyId: "a", locale: "fr", text: "Salut" };
    const waiting = pendingEdit(scope, { case: "saveTranslation", value } as never);
    await replica.enqueue(owner, waiting);
    await new Promise((resolve) => (indexedDB.deleteDatabase("harmonia").onsuccess = resolve));
    const other = new IndexedDbReplica();
    const { clientId } = await other.queue(owner);
    const queue = await replica.queue(owner);
    expect([queue.clientId, queue.counter]).toEqual([clientId, BigInt(1)]);
    const ids = (await other.queue(owner)).edits.map(({ mutation }) => mutation.mutationId);
    expect(ids).toEqual([waiting.mutation.mutationId]);
  });

  // HL-2644: the tab that made the queue again had not seen the other one's last edit.
  it("keeps the edits of every tab that had read the queue before it was cleared", async () => {
    const edit = (text: string) =>
      pendingEdit(scope, {
        case: "saveTranslation",
        value: { keyId: text, locale: "fr", text },
      } as never);
    const [refused, both, unseen, first, later] = ["r", "both", "unseen", "first", "later"].map(
      edit,
    );
    const other = new IndexedDbReplica();
    await replica.enqueue(owner, refused);
    const rejection = create(RejectedSchema);
    await replica.settle(owner, refused.mutation.mutationId, { rejection });
    await replica.enqueue(owner, both);
    const { clientId } = await other.queue(owner);
    await replica.enqueue(owner, unseen);
    await new Promise((resolve) => (indexedDB.deleteDatabase("harmonia").onsuccess = resolve));

    await other.enqueue(owner, first);
    await replica.enqueue(owner, later);
    for (const tab of [replica, other]) {
      const queue = await tab.queue(owner);
      expect(queue.edits.map(({ mutation }) => [mutation.mutationId, mutation.counter])).toEqual(
        [both, first, unseen, later].map(({ mutation }, index) => [
          mutation.mutationId,
          BigInt(index + 2),
        ]),
      );
      expect([queue.clientId, queue.counter]).toEqual([clientId, BigInt(5)]);
      expect(queue.rejected).toHaveLength(1);
    }
  });

  it("does not bring back edits that another tab retired", async () => {
    const value = { keyId: "a", locale: "fr", text: "Salut" };
    const waiting = pendingEdit(scope, { case: "saveTranslation", value } as never);
    await replica.enqueue(owner, { ...waiting, createdAt: 0 });
    await new IndexedDbReplica().retire(owner);
    const { edits, rejected } = await replica.queue(owner);
    expect([edits.length, rejected?.length]).toEqual([0, 1]);
  });

  it("tells the keys of whole files from those of other scopes", () => {
    const keyOf = (part: object) => scopeKey(create(ScopeSchema, { ...scope, ...part }));
    expect(isWholeFileKey(keyOf({}))).toBe(true);
    expect(isWholeFileKey(keyOf({ kind: ScopeKind.LANGUAGE_RESOURCES }))).toBe(false);
    expect(isWholeFileKey(keyOf({ kind: ScopeKind.PROJECT_QUERIES, fileId: "" }))).toBe(false);
  });

  it("does not store a file again that was closed by signing out", async () => {
    const cache = file(["a"]);
    await replica.load(owner, scope);
    await replica.store(owner, scope, cache);
    await new IndexedDbReplica().clearRows();
    const storing = replica.store(owner, scope, cache);
    replica.release(owner, scope);
    await storing;
    expect((await stored()).keys.size).toBe(0);
  });

  describe("with a limit", () => {
    const fileScope = (fileId: string) => create(ScopeSchema, { ...scope, fileId });
    const size = CACHE_KINDS.reduce(
      (sum, kind) => sum + chunkBytes({ kind, index: 0, rows: [...file(["a"])[kind].values()] }),
      0,
    );
    const limited = () => new IndexedDbReplica(undefined, { maxBytes: size * 2 });
    /** Which of the files are stored. */
    async function kept(...fileIds: string[]) {
      const reader = new IndexedDbReplica();
      const caches = await Promise.all(fileIds.map((id) => reader.load(owner, fileScope(id))));
      return fileIds.filter((_, index) => caches[index].cursor);
    }
    let now = 0;
    /** Opens a file as the client does, and closes it again. */
    async function visit(fileId: string, tab = limited()) {
      vi.setSystemTime((now += 1000));
      const cache = await tab.load(owner, fileScope(fileId));
      await tab.store(owner, fileScope(fileId), cache.cursor ? cache : file(["a"]));
      tab.release(owner, fileScope(fileId));
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const held = new Set<string>();
      vi.stubGlobal("navigator", {
        locks: {
          request: async (name: string, _options: unknown, work: () => Promise<void>) => {
            held.add(name);
            await work();
            held.delete(name);
          },
          query: async () => ({ held: [...held].map((name) => ({ name })) }),
        },
      });
    });

    it("removes the file opened longest ago, which can be opened and stored again", async () => {
      await visit("one");
      await visit("two");
      await visit("one");
      await visit("three");
      expect(await kept("one", "two", "three")).toEqual(["one", "three"]);
      await visit("two");
      expect(await kept("one", "two", "three")).toEqual(["two", "three"]);
    });

    it("keeps a file that another tab has open, and unsent edits", async () => {
      await visit("one");
      const other = limited();
      await other.load(owner, fileScope("one"));
      const value = { keyId: "a", locale: "fr", text: "Salut" };
      await other.enqueue(
        owner,
        pendingEdit(fileScope("one"), { case: "saveTranslation", value } as never),
      );
      await visit("two");
      await visit("three");
      expect(await kept("one", "two", "three")).toEqual(["one", "three"]);
      other.release(owner, fileScope("one"));
      await visit("two");
      expect(await kept("one", "two", "three")).toEqual(["two", "three"]);
      expect((await other.queue(owner)).edits).toHaveLength(1);
    });

    it("does not store a file there is no room for, and leaves the others", async () => {
      await visit("one");
      const large = file(["a", "b", "c"]);
      const tab = limited();
      await tab.load(owner, fileScope("large"));
      expect(await writes(() => tab.store(owner, fileScope("large"), large))).toEqual([]);
      large.cursor = "c2";
      await tab.store(owner, fileScope("large"), large);
      expect(await kept("one", "large")).toEqual(["one"]);
      // It fits once strings were deleted.
      for (const id of ["b", "c"]) {
        large.keys.delete(id);
        large.rows.delete(id);
      }
      await tab.store(owner, fileScope("large"), large);
      expect(await kept("one", "large")).toEqual(["one", "large"]);
    });

    it("neither counts nor removes what is exempt", async () => {
      const chosen = [fileScope("one"), fileScope("two"), fileScope("three")].map(scopeKey);
      const exempt = () => (key: string) => chosen.includes(key);
      const tab = new IndexedDbReplica(undefined, { maxBytes: size * 2, exempt });
      for (const fileId of ["one", "two", "three", "four", "five", "six"]) await visit(fileId, tab);
      const files = ["one", "two", "three", "four", "five", "six"];
      expect(await kept(...files)).toEqual(["one", "two", "three", "five", "six"]);
      await visit("one", tab);
      expect(await kept(...files)).toEqual(["one", "two", "three", "five", "six"]);
    });

    it("counts what a stored file grows by", async () => {
      await visit("one");
      const tab = limited();
      const scope = fileScope("two");
      await tab.store(owner, scope, file(["a"]));
      const cache = await tab.load(owner, scope);
      cache.keys.set("b", key("b"));
      vi.setSystemTime((now += 1000));
      await tab.store(owner, scope, cache);
      expect(await kept("one", "two")).toEqual(["two"]);
    });
  });
});
