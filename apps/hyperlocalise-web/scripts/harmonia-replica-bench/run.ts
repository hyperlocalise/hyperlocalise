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
 * Measures the browser copy of a Harmonia scope at several file sizes (HL-1138): the snapshot, the
 * IndexedDB replica as the client writes it, what one change costs, and memory.
 *
 *   node scripts/harmonia-replica-bench/run.ts [--sizes 1000,10000] [--repeats 3] [--deltas 10]
 *     [--text-bytes 60] [--slowdown 1] [--electron <path to the Electron binary>] [--out results.json]
 *
 * Every size starts with an empty browser profile. Run it on an idle machine.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { _electron, chromium, type Page } from "playwright";

import type { Bench } from "./page";

declare const bench: Bench;

const { values: flags } = parseArgs({
  options: {
    sizes: { type: "string", default: "1000,10000,25000,50000,100000" },
    repeats: { type: "string", default: "3" },
    deltas: { type: "string", default: "10" },
    "text-bytes": { type: "string", default: "60" },
    slowdown: { type: "string", default: "1" },
    electron: { type: "string" },
    out: { type: "string" },
  },
});
const sizes = flags.sizes.split(",").map(Number);
const repeats = Number(flags.repeats);
const deltas = Number(flags.deltas);
const textBytes = Number(flags["text-bytes"]);
/** How many times slower the page's CPU runs, to stand in for a slower device. */
const slowdown = Number(flags.slowdown);
if (
  [...sizes, repeats, deltas, textBytes, slowdown].some(
    (value) => !Number.isInteger(value) || value < 1,
  )
)
  throw new Error(
    "--sizes, --repeats, --deltas, --text-bytes and --slowdown take whole numbers above zero",
  );

/** Files open at once and segments in each: the editor follows at most 16 files, 48 scopes. */
const OPEN_FILES = [
  [16, 1000],
  [48, 1000],
  [16, 5000],
  [48, 5000],
];

const here = import.meta.dirname;
const work = mkdtempSync(join(tmpdir(), "harmonia-replica-bench-"));
let script: Buffer;
let origin = "";

// IndexedDB needs a real origin.
const server = createServer((request, response) => {
  if (request.url === "/page.js")
    return response.writeHead(200, { "content-type": "text/javascript" }).end(script);
  response
    .writeHead(200, { "content-type": "text/html" })
    .end('<!doctype html><title>bench</title><script type="module" src="/page.js"></script>');
});

function bytesOnDisk(path: string): number {
  if (!existsSync(path)) return 0;
  const entry = lstatSync(path);
  if (!entry.isDirectory()) return entry.blocks * 512;
  return readdirSync(path).reduce((sum, name) => sum + bytesOnDisk(join(path, name)), 0);
}

let version = "";
async function withProfile<T>(use: (page: Page, databaseBytes: () => number) => Promise<T>) {
  const profile = mkdtempSync(join(work, "profile-"));
  const databases = join(profile, flags.electron ? "" : "Default", "IndexedDB");
  let close: (() => Promise<void>) | undefined;
  try {
    let page: Page;
    if (flags.electron) {
      const app = await _electron.launch({
        executablePath: flags.electron,
        args: [join(here, "electron-main.cjs")],
        env: { ...process.env, BENCH_PROFILE: profile, BENCH_ORIGIN: origin } as Record<
          string,
          string
        >,
      });
      close = () => app.close();
      page = await app.firstWindow();
      version = `Electron ${await app.evaluate(() => process.versions.electron)}`;
    } else {
      const context = await chromium.launchPersistentContext(profile);
      close = () => context.close();
      page = await context.newPage();
      version = `Chromium ${context.browser()?.version() ?? ""}`;
    }
    await open(page);
    // Lasts as long as this session, across page loads.
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: slowdown });
    return await use(page, () => bytesOnDisk(databases));
  } finally {
    await close?.();
    rmSync(profile, { recursive: true, force: true });
  }
}

async function open(page: Page) {
  await page.goto(origin);
  await page.waitForFunction(() => "bench" in globalThis);
}

async function heap(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("HeapProfiler.collectGarbage");
  const { usedSize } = await session.send("Runtime.getHeapUsage");
  await session.detach();
  return usedSize;
}

/** Loads in a fresh page, as opening the editor again does. */
async function reopen<T>(page: Page, load: () => Promise<T>) {
  await open(page);
  const before = await heap(page);
  const result = await load();
  return { ...result, heap: (await heap(page)) - before };
}

async function measure(segments: number) {
  const args = [segments, deltas, textBytes] as const;
  return withProfile(async (page, databaseBytes) => {
    const written = await page.evaluate(([n, d, t]) => bench.write(n, d, t), args);
    const loaded = await reopen(page, () => page.evaluate(() => bench.read(1)));
    return { segments, ...written, loaded, disk: databaseBytes() };
  });
}

function quantile(values: number[], q: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}
const median = (values: number[]) => quantile(values, 0.5);
const ms = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));
const mb = (bytes: number) => (bytes / 1e6).toFixed(1);
const row = (cells: (string | number)[]) => console.log(`| ${cells.join(" | ")} |`);
function header(...cells: string[]) {
  row(cells);
  row(cells.map(() => "--"));
}

type Run = Awaited<ReturnType<typeof measure>>;
async function measureAll() {
  execFileSync("bun", ["build", join(here, "page.ts"), "--target=browser", `--outdir=${work}`]);
  script = readFileSync(join(work, "page.js"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

  const results: Run[][] = [];
  for (const size of sizes) {
    const runs: Run[] = [];
    for (let repeat = 0; repeat < repeats; repeat++) runs.push(await measure(size));
    results.push(runs);
    console.error(`measured ${size} segments`);
  }

  const openFiles = [];
  for (const [scopes, segments] of OPEN_FILES) {
    openFiles.push(
      await withProfile(async (page, databaseBytes) => {
        const args = [scopes, segments, textBytes] as const;
        await page.evaluate(([s, n, t]) => bench.writeMany(s, n, t), args);
        const loaded = await reopen(page, () => page.evaluate((s) => bench.read(s), scopes));
        return { scopes, segments, ...loaded, disk: databaseBytes() };
      }),
    );
    console.error(`measured ${scopes} open files of ${segments}`);
  }
  return { results, openFiles };
}

async function measureAndCleanUp() {
  try {
    return await measureAll();
  } finally {
    server.close();
    rmSync(work, { recursive: true, force: true });
  }
}
const { results, openFiles } = await measureAndCleanUp();

const mid = (runs: Run[], pick: (run: Run) => number) => median(runs.map(pick));
const changesOf = (runs: Run[], field: "ms" | "blocked") =>
  runs.flatMap((run) => run.changes.map((change) => change[field]));

console.log(
  `${version}. Median of ${repeats} runs, ${deltas} changes in each, CPU slowed ${slowdown}x. Times in ms, sizes in MB.\n`,
);
header(
  "Segments",
  "Snapshot",
  "Gzipped",
  "Decode",
  "Store",
  "Store, page blocked",
  "Load",
  "Load, page blocked",
  "Heap",
  "On disk",
  "storage.estimate",
);
for (const runs of results)
  row([
    runs[0].segments,
    mb(mid(runs, (run) => run.bytes)),
    mb(mid(runs, (run) => run.gzipped)),
    ms(mid(runs, (run) => run.decodeMs)),
    ms(mid(runs, (run) => run.storeMs)),
    ms(mid(runs, (run) => run.storeBlocked)),
    ms(mid(runs, (run) => run.loaded.ms)),
    ms(mid(runs, (run) => run.loaded.blocked)),
    mb(mid(runs, (run) => run.loaded.heap)),
    mb(mid(runs, (run) => run.disk)),
    mb(mid(runs, (run) => run.estimate)),
  ]);

console.log("\nOne change from someone else:\n");
header("Segments", "Median", "p95", "Page blocked");
for (const runs of results)
  row([
    runs[0].segments,
    ms(median(changesOf(runs, "ms"))),
    ms(quantile(changesOf(runs, "ms"), 0.95)),
    ms(median(changesOf(runs, "blocked"))),
  ]);

console.log("\nFiles open at once, one run:\n");
header("Files", "Segments in each", "Load all", "Heap", "On disk");
for (const open of openFiles)
  row([open.scopes, open.segments, ms(open.ms), mb(open.heap), mb(open.disk)]);

if (flags.out) writeFileSync(flags.out, JSON.stringify({ version, results, openFiles }, null, 2));
