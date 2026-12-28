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
 * Measures what a limit on the replica's size depends on (HL-1106): the space a string really takes,
 * whether a fuller database is slower, how long signing out takes to clear it, whether the space of
 * removed files is used again, and whether rows can still be read in the browser's files.
 *
 *   node scripts/harmonia-replica-bench/limit.ts [--engine chromium|firefox|webkit]
 *     [--files 20,54,140,280] [--script latin|ja]
 *
 * A file has 5,000 strings. `webkit` is Safari's engine in a small window of its own, and needs a
 * Mac with Xcode's command line tools. Leave its window in view: macOS stops a hidden one. Every
 * size starts with an empty profile, which is deleted afterwards. Run one engine at a time.
 */
import { execFileSync, spawn } from "node:child_process";
import {
  type Stats,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { chromium, firefox } from "playwright";

import type { Phase, PhaseResult } from "./limit-page";

const PHASE_TIMEOUT_MS = 90_000;
const PHASES: Phase[] = ["fill", "use", "remove", "refill", "clear"];
const FILE_STRINGS = 5000;
const MARKER = "project_benchmark";
const WEBVIEW = "harmonia-limit-webview";

const { values: flags } = parseArgs({
  options: {
    engine: { type: "string", default: "chromium" },
    files: { type: "string", default: "20,54,140,280" },
    script: { type: "string", default: "latin" },
  },
});
const { engine, script } = flags;
const sizes = flags.files.split(",").map(Number);
if (sizes.some((size) => !Number.isInteger(size) || size < 2))
  throw new Error("--files takes whole numbers above one");
if (!["chromium", "firefox", "webkit"].includes(engine))
  throw new Error("--engine takes chromium, firefox or webkit");

const here = import.meta.dirname;
const work = mkdtempSync(join(tmpdir(), "harmonia-limit-bench-"));

/** Adds up what `measure` says of every file under a path. */
function sumFiles(path: string, measure: (file: string, stats: Stats) => number): number {
  const stats = lstatSync(path, { throwIfNoEntry: false });
  if (!stats) return 0;
  if (!stats.isDirectory()) return measure(path, stats);
  return readdirSync(path).reduce((sum, name) => sum + sumFiles(join(path, name), measure), 0);
}
const bytesOnDisk = (path: string) => sumFiles(path, (_, { blocks }) => blocks * 512);
const markersOnDisk = (path: string) =>
  sumFiles(path, (file) => readFileSync(file).toString("latin1").split(MARKER).length - 1);

let onResult: (body: { result?: PhaseResult; error?: string }) => void = () => {};
const server = createServer((request, response) => {
  if (request.url === "/page.js")
    return response
      .writeHead(200, { "content-type": "text/javascript" })
      .end(readFileSync(join(work, "limit-page.js")));
  if (request.url !== "/results")
    return response
      .writeHead(200, { "content-type": "text/html" })
      .end('<!doctype html><title>bench</title><script type="module" src="/page.js"></script>');
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    response.writeHead(204).end();
    onResult(JSON.parse(body));
  });
});

/** A new browser profile: where it keeps its databases, and what opens a page in it. */
function newProfile() {
  if (engine === "webkit") {
    const id = crypto.randomUUID();
    const path = join(homedir(), "Library/WebKit", WEBVIEW, "WebsiteDataStore", id);
    const open = async (url: string) => {
      const view = spawn(join(work, WEBVIEW), [url, id], { stdio: ["pipe", "ignore", "ignore"] });
      const closed = new Promise((resolve) => view.on("exit", resolve));
      return async () => {
        view.stdin.end();
        await closed;
      };
    };
    return { path, databases: path, open };
  }
  const path = mkdtempSync(join(work, "profile-"));
  const databases = join(path, engine === "firefox" ? "storage" : "Default/IndexedDB");
  const open = async (url: string) => {
    const browser = engine === "firefox" ? firefox : chromium;
    const context = await browser.launchPersistentContext(path);
    await (await context.newPage()).goto(url);
    return () => context.close();
  };
  return { path, databases, open };
}

async function measure(files: number, origin: string) {
  const profile = newProfile();
  const times: PhaseResult = {};
  const disk: Partial<Record<Phase, number>> = {};
  try {
    for (const phase of PHASES) {
      const answer = Promise.withResolvers<PhaseResult>();
      const timeout = setTimeout(
        () => answer.reject(new Error(`No answer from ${phase}`)),
        PHASE_TIMEOUT_MS,
      );
      onResult = ({ result, error }) =>
        result ? answer.resolve(result) : answer.reject(new Error(error));
      const query = new URLSearchParams({ phase, files: String(files), script });
      const close = await profile.open(`${origin}?${query}`);
      try {
        Object.assign(times, await answer.promise);
      } finally {
        clearTimeout(timeout);
        await close();
      }
      disk[phase] = bytesOnDisk(profile.databases);
    }
    return { files, times, disk, left: markersOnDisk(profile.databases) };
  } finally {
    rmSync(profile.path, { recursive: true, force: true });
  }
}

const ms = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));
const mb = (bytes = 0) => String(Math.round(bytes / 1e6));
const print = (cells: (string | number)[]) => console.log(`| ${cells.join(" | ")} |`);

try {
  const page = join(here, "limit-page.ts");
  execFileSync("bun", ["build", page, "--target=browser", `--outdir=${work}`]);
  if (engine === "webkit")
    execFileSync("swiftc", ["-O", join(here, "limit-webview.swift"), "-o", join(work, WEBVIEW)]);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

  console.log(`${engine}, ${script} text. Times in ms, sizes in MB.\n`);
  const columns = [
    "Strings",
    "Counted",
    "On disk",
    "Store a file",
    "Load a file",
    "One change",
    "Remove a file",
    "On disk, half replaced",
    "Clear all",
    "On disk, cleared",
    "Rows found in files, cleared",
  ];
  print(columns);
  print(columns.map(() => "--"));
  for (const size of sizes) {
    const { files, times, disk, left } = await measure(size, origin);
    const strings = files * FILE_STRINGS;
    print([
      strings,
      mb(times.bytesPerString * strings),
      mb(disk.fill),
      ms(times.storeMs),
      ms(times.loadMs),
      ms(times.changeMs),
      ms(times.removeMs),
      mb(disk.refill),
      ms(times.clearMs),
      mb(disk.clear),
      left,
    ]);
  }
} finally {
  server.close();
  rmSync(work, { recursive: true, force: true });
}
