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
/**
 * The part of the replica benchmark that runs in the browser, over the client's own codec, record
 * code and IndexedDB replica. `run.ts` calls it. Editor rendering is not part of it.
 */
import { create, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";

import { decodeServerMessage } from "../../src/lib/harmonia/codec";
import {
  RecordSchema,
  TranslationOrigin,
  TranslationStatus,
  type Record as EntityRecord,
} from "../../src/lib/harmonia/gen/harmonia/v1/entities_pb";
import { ServerMessageSchema } from "../../src/lib/harmonia/gen/harmonia/v1/envelope_pb";
import { ScopeSchema } from "../../src/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import { HARMONIA_DATABASE, IndexedDbReplica } from "../../src/lib/harmonia/indexed-db-replica";
import { applyDelta, applyRecord, type Cache, emptyCache } from "../../src/lib/harmonia/replica";

/** The gateway's DefaultSnapshotPageSize. */
const PAGE_SIZE = 500;
const owner = { userId: "bench-user", organizationId: "bench-organization" };
const scopeOf = (index: number) =>
  create(ScopeSchema, {
    organizationId: owner.organizationId,
    projectId: "project_benchmark",
    branch: "main",
    fileId: `file-${index}`,
    locale: "fr",
  });

const pad = (text: string, bytes: number) =>
  text.repeat(Math.ceil(bytes / text.length)).slice(0, bytes);

/** Mostly short labels, some sentences and a few paragraphs, averaging about `textBytes`. */
function sourceText(n: number, textBytes: number) {
  if (n % 20 === 0) return pad(`Paragraph ${n} explains a setting in some detail. `, textBytes * 6);
  if (n % 4 === 0) return pad(`Save your changes before you leave ${n} `, textBytes * 1.2);
  return pad(`Button label ${n} `, textBytes * 0.6);
}

function* records(segments: number, fileId: string, textBytes: number): Generator<EntityRecord> {
  const ids: string[] = [];
  const updatedAt = timestampFromMs(Date.now());
  for (let n = 0; n < segments; n++) {
    const id = crypto.randomUUID();
    ids.push(id);
    yield create(RecordSchema, {
      entity: {
        case: "key",
        value: {
          id,
          projectId: "project_benchmark",
          branch: "main",
          fileId,
          name: `screens.${n % 400}.section_${n % 37}.label_${n}`,
          sourceText: sourceText(n, textBytes),
          context: n % 3 === 0 ? "Shown on the settings screen" : "",
          version: BigInt(1),
          updatedAt,
        },
      },
    });
  }
  for (let n = 0; n < segments; n++) yield translation(ids[n], sourceText(n, textBytes), 1);
}

function translation(
  keyId: string,
  text: string,
  version: number,
  id: string = crypto.randomUUID(),
) {
  return create(RecordSchema, {
    entity: {
      case: "translation",
      value: {
        id,
        keyId,
        locale: "fr",
        text,
        status: TranslationStatus.DRAFT,
        origin: TranslationOrigin.HUMAN,
        version: BigInt(version),
        updatedAt: timestampFromMs(Date.now()),
      },
    },
  });
}

function snapshotFrames(segments: number, fileId: string, textBytes: number) {
  const frames: Uint8Array<ArrayBuffer>[] = [];
  const flush = (page: EntityRecord[], complete: boolean) =>
    frames.push(
      toBinary(
        ServerMessageSchema,
        create(ServerMessageSchema, {
          body: {
            case: "snapshot",
            value: { records: page, complete, cursor: complete ? "0" : "" },
          },
        }),
      ),
    );
  let page: EntityRecord[] = [];
  for (const record of records(segments, fileId, textBytes)) {
    if (page.length === PAGE_SIZE) {
      flush(page, false);
      page = [];
    }
    page.push(record);
  }
  flush(page, true);
  return frames;
}

async function gzippedBytes(frames: Uint8Array<ArrayBuffer>[]) {
  const stream = new Blob(frames).stream().pipeThrough(new CompressionStream("gzip"));
  return (await new Response(stream).arrayBuffer()).byteLength;
}

/** How long `work` takes, and the longest time in it that the page could not react. */
async function timed<T>(work: () => T | Promise<T>) {
  const { port1, port2 } = new MessageChannel();
  let blocked = 0;
  let last = performance.now();
  let running = true;
  port1.onmessage = () => {
    const now = performance.now();
    blocked = Math.max(blocked, now - last);
    last = now;
    if (running) port2.postMessage(0);
  };
  port2.postMessage(0);
  await new Promise((resolve) => setTimeout(resolve, 20));
  last = performance.now();
  blocked = 0;
  const start = performance.now();
  const result = await work();
  const ms = performance.now() - start;
  await new Promise((resolve) => setTimeout(resolve, 20));
  running = false;
  port1.close();
  return { result, ms, blocked };
}

function receive(frames: Uint8Array<ArrayBuffer>[]) {
  const snapshot = emptyCache();
  let cursor = "";
  for (const frame of frames) {
    const { body } = decodeServerMessage(frame);
    if (body.case !== "snapshot") throw new Error("Expected a snapshot");
    for (const record of body.value.records) applyRecord(snapshot, record);
    cursor = body.value.cursor;
  }
  return { ...snapshot, cursor };
}

/** The copies HarmoniaClient.publish makes for its listeners. */
const view = (cache: Cache) => ({
  rows: new Map(cache.rows),
  keys: new Map(cache.keys),
  comments: new Map(cache.comments),
  locks: new Map(cache.locks),
});

function deltaFrame(keyId: string, id: string, n: number) {
  const change = {
    case: "upsert" as const,
    value: translation(keyId, `Edited by a colleague ${n}`, n + 2, id),
  };
  return toBinary(
    ServerMessageSchema,
    create(ServerMessageSchema, {
      body: { case: "delta", value: { cursor: String(n + 1), changes: [{ change }] } },
    }),
  );
}

/** Fails when the replica does not hold exactly what this page does. */
async function checkStored(cache: Cache) {
  const replica = new IndexedDbReplica();
  const stored = await replica.load(owner, scopeOf(0));
  await replica.close();
  const isSame =
    stored.cursor === cache.cursor &&
    stored.keys.size === cache.keys.size &&
    stored.rows.size === cache.rows.size &&
    [...stored.keys.keys()].join() === [...cache.keys.keys()].join() &&
    [...cache.rows].every(([id, row]) => stored.rows.get(id)?.text === row.text);
  if (!isSame) throw new Error("The replica does not hold what was stored");
}

/** Takes a snapshot into the replica, then `deltas` changes to single strings. */
async function write(segments: number, deltas: number, textBytes: number) {
  const scope = scopeOf(0);
  const replica = new IndexedDbReplica();
  await replica.queue(owner);
  const frames = snapshotFrames(segments, scope.fileId, textBytes);
  const bytes = frames.reduce((sum, frame) => sum + frame.byteLength, 0);
  const gzipped = await gzippedBytes(frames);
  const decode = await timed(() => receive(frames));
  const cache = decode.result;
  const store = await timed(() => replica.store(owner, scope, cache));
  const estimateAfterStore = (await navigator.storage.estimate()).usage ?? 0;

  const keyIds = [...cache.keys.keys()];
  const changes: { ms: number; blocked: number }[] = [];
  for (let n = 0; n < deltas; n++) {
    const keyId = keyIds[(n * 7919) % keyIds.length];
    const frame = deltaFrame(keyId, cache.rows.get(keyId)?.id ?? "", n);
    const { ms, blocked } = await timed(async () => {
      const { body } = decodeServerMessage(frame);
      if (body.case !== "delta") throw new Error("Expected a delta");
      applyDelta(cache, body.value);
      await replica.store(owner, scope, cache);
      return view(cache).rows.size;
    });
    changes.push({ ms, blocked });
  }
  await replica.close();
  await checkStored(cache);
  return {
    bytes,
    gzipped,
    decodeMs: decode.ms,
    storeMs: store.ms,
    storeBlocked: store.blocked,
    changes,
    estimateAfterStore,
    estimate: (await navigator.storage.estimate()).usage ?? 0,
  };
}

/** Holds what `read` loaded, so that the heap can be measured with it. */
const held: unknown[] = [];

async function read(scopes: number) {
  const replica = new IndexedDbReplica();
  await replica.queue(owner);
  const load = await timed(async () => {
    for (let index = 0; index < scopes; index++) {
      const cache = await replica.load(owner, scopeOf(index));
      if (cache.keys.size === 0) throw new Error("The replica is empty");
      held.push(cache, view(cache));
    }
  });
  return { ms: load.ms, blocked: load.blocked };
}

/** Stores several files, one after the other, as opening them does. */
async function writeMany(scopes: number, segments: number, textBytes: number) {
  const replica = new IndexedDbReplica();
  for (let index = 0; index < scopes; index++) {
    const scope = scopeOf(index);
    const cache = receive(snapshotFrames(segments, scope.fileId, textBytes));
    await replica.store(owner, scope, cache);
  }
  await replica.close();
}

const dropDatabase = (name: string) =>
  new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });

/** For a browser that Playwright does not drive: measures one size after the other in this page. */
async function runHere(sizes: number[], repeats: number, deltas: number, textBytes: number) {
  const runs = [];
  let wasHidden = document.hidden;
  document.addEventListener("visibilitychange", () => (wasHidden ||= document.hidden));
  for (const segments of sizes) {
    for (let repeat = 0; repeat < repeats; repeat++) {
      document.title = `${segments} segments, run ${repeat + 1}`;
      const written = await write(segments, deltas, textBytes);
      const loaded = await timed(async () => {
        const replica = new IndexedDbReplica();
        const cache = await replica.load(owner, scopeOf(0));
        if (cache.keys.size !== segments) throw new Error("The replica is not complete");
        await replica.close();
      });
      await dropDatabase(HARMONIA_DATABASE);
      runs.push({ segments, ...written, load: { ms: loaded.ms, blocked: loaded.blocked } });
    }
  }
  document.title = "Done";
  return { userAgent: navigator.userAgent, wasHidden, runs };
}

const bench = { runHere, write, read, writeMany };
export type Bench = typeof bench;
Object.assign(globalThis, { bench });
