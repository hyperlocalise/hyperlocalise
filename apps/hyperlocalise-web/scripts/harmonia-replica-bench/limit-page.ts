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
 * The part of the storage limit benchmark that runs in the browser. `limit.ts` opens this page once
 * for each phase, in a browser that was closed in between.
 */
import { create, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";

import {
  type Key,
  KeySchema,
  type Translation,
  TranslationSchema,
} from "../../src/lib/harmonia/gen/harmonia/v1/entities_pb";
import { ScopeSchema } from "../../src/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import { IndexedDbReplica } from "../../src/lib/harmonia/indexed-db-replica";
import { type Cache, emptyCache } from "../../src/lib/harmonia/replica";

/** Strings in each file. */
const FILE_STRINGS = 5000;
/** Different files to store. Later ones repeat them under another name. */
const VARIANTS = 12;
/** In every string, so that `limit.ts` can look for rows in the browser's files. */
const MARKER = "project_benchmark";
const LETTERS = "eeeeaaatttiiinnnooosssrrrllddccuummppggbfvhyqjkxwz";

const owner = { userId: "bench-user", organizationId: "bench-organization" };
const scopeOf = (index: number) =>
  create(ScopeSchema, {
    organizationId: owner.organizationId,
    projectId: MARKER,
    branch: "main",
    fileId: `file-${index}`,
    locale: "fr",
  });

let seed = 42;
/** The same numbers in every run. */
function random(below: number) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 8) % below;
}
/** Made-up words, so that the text does not compress as repeated text does. */
const words = Array.from({ length: 6000 }, () =>
  Array.from({ length: 2 + random(9) }, () => LETTERS[random(LETTERS.length)]).join(""),
);

/** Mostly short labels, some sentences and a few paragraphs. */
function textOf(n: number, script: string) {
  const size = n % 20 === 0 ? 360 : n % 4 === 0 ? 72 : 36;
  let text = "";
  // Japanese says the same in about half the characters.
  if (script === "ja")
    while (text.length < size / 2)
      text += String.fromCharCode(random(3) ? 0x3041 + random(160) : 0x4e00 + random(2500));
  else while (text.length < size) text += `${words[Math.min(random(6000), random(6000))]} `;
  return text;
}

function file(index: number, script: string): Cache {
  const cache = emptyCache("c1");
  const updatedAt = timestampFromMs(Date.now());
  for (let n = 0; n < FILE_STRINGS; n++) {
    const id = crypto.randomUUID();
    const key = create(KeySchema, {
      id,
      projectId: MARKER,
      branch: "main",
      fileId: `file-${index}`,
      name: `screens.${words[random(400)]}.${words[random(6000)]}_${n}`,
      sourceText: textOf(n, "latin"),
      context: n % 3 ? "" : textOf(1, "latin"),
      version: BigInt(1),
      updatedAt,
    });
    const translation = create(TranslationSchema, {
      id: crypto.randomUUID(),
      keyId: id,
      locale: "fr",
      text: textOf(n, script),
      version: BigInt(1),
      updatedAt,
    });
    cache.keys.set(id, key);
    cache.rows.set(id, translation);
  }
  return cache;
}

const bytesOf = (cache: Cache) =>
  [...cache.keys.values()].reduce((sum, row: Key) => sum + toBinary(KeySchema, row).length, 0) +
  [...cache.rows.values()].reduce(
    (sum, row: Translation) => sum + toBinary(TranslationSchema, row).length,
    0,
  );

async function timed(work: () => Promise<unknown>) {
  const start = performance.now();
  await work();
  return performance.now() - start;
}
const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];

async function withReplica<T>(work: (replica: IndexedDbReplica) => Promise<T>) {
  const replica = new IndexedDbReplica();
  await replica.queue(owner);
  const result = await work(replica);
  await replica.close();
  return result;
}

async function storeFiles(replica: IndexedDbReplica, from: number, count: number, script: string) {
  const variants = Array.from({ length: Math.min(count, VARIANTS) }, (_, n) => file(n, script));
  const ms = await timed(async () => {
    for (let n = 0; n < count; n++) {
      const variant = variants[n % variants.length];
      // Another map is another snapshot, which is stored whole.
      await replica.store(owner, scopeOf(from + n), { ...variant, keys: new Map(variant.keys) });
    }
  });
  return { bytesPerString: bytesOf(variants[0]) / FILE_STRINGS, storeMs: ms / count };
}

const phases = {
  fill: (files: number, script: string) =>
    withReplica((replica) => storeFiles(replica, 0, files, script)),
  /** Opens seven files, and saves five changes in each. */
  use: (files: number) =>
    withReplica(async (replica) => {
      const loads: number[] = [];
      const changes: number[] = [];
      for (let n = 0; n < 7; n++) {
        const scope = scopeOf(Math.floor((n * files) / 7));
        let cache = emptyCache();
        loads.push(await timed(async () => (cache = await replica.load(owner, scope))));
        if (cache.keys.size !== FILE_STRINGS) throw new Error("The replica is not complete");
        const ids = [...cache.rows.keys()];
        for (let change = 0; change < 5; change++) {
          const id = ids[random(FILE_STRINGS)];
          const row = cache.rows.get(id);
          if (!row) throw new Error("A string has no translation");
          cache.rows.set(id, create(TranslationSchema, { ...row, text: `Changed ${change}` }));
          changes.push(await timed(() => replica.store(owner, scope, cache)));
        }
      }
      return { loadMs: median(loads), changeMs: median(changes) };
    }),
  /** Removes half of the files, as a limit does. */
  remove: (files: number) =>
    withReplica(async (replica) => {
      const times: number[] = [];
      for (let n = 0; n < Math.floor(files / 2); n++)
        times.push(await timed(() => replica.remove(owner, scopeOf(n))));
      return { removeMs: median(times) };
    }),
  /** Stores as many files as `remove` took, to see whether their space is used again. */
  refill: (files: number, script: string) =>
    withReplica(async (replica) => {
      await storeFiles(replica, files, Math.floor(files / 2), script);
      return {};
    }),
  /** What signing out does. */
  clear: async () => {
    const clearMs = await timed(async () => {
      const replica = new IndexedDbReplica();
      await replica.clearRows();
      await replica.close();
    });
    return { clearMs };
  },
};
export type Phase = keyof typeof phases;
/** Milliseconds, and the size of a string as the client sends it. */
export type PhaseResult = Record<string, number>;

const parameters = new URLSearchParams(location.search);
const runPhase = async (): Promise<PhaseResult> => {
  const [, phase] = Object.entries(phases).find(([name]) => name === parameters.get("phase")) ?? [];
  if (!phase) throw new Error("There is no such phase");
  return phase(Number(parameters.get("files")), parameters.get("script") ?? "latin");
};
void runPhase()
  .then(
    (result: PhaseResult) => ({ result }),
    (error: unknown) => ({ error: String(error) }),
  )
  .then((body) => fetch("/results", { method: "POST", body: JSON.stringify(body) }));
