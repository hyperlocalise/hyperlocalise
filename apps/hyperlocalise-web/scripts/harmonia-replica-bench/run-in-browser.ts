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
 * The replica benchmark in a browser that is installed here, such as Safari, or on another device.
 * It opens the page, waits for its results and prints them. Heap and size on disk are not measured:
 * only `run.ts` can read them. Keep the window in front until its title says "Done".
 *
 *   node scripts/harmonia-replica-bench/run-in-browser.ts --app Safari [--sizes 5000,10000]
 *     [--repeats 2] [--deltas 5] [--text-bytes 60]
 *
 * `--playwright firefox` or `--playwright webkit` uses Playwright's build instead of --app. With
 * neither it prints the address and waits for you to open it. A browser may count the storage of
 * databases already deleted, so compare storage with one size in each run.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { type Browser, chromium, firefox, webkit } from "playwright";

import type { Bench } from "./page";

const TIMEOUT_MS = 5 * 60_000;
const { values: flags } = parseArgs({
  options: {
    app: { type: "string" },
    playwright: { type: "string" },
    sizes: { type: "string", default: "5000,10000,25000,50000" },
    repeats: { type: "string", default: "2" },
    deltas: { type: "string", default: "5" },
    "text-bytes": { type: "string", default: "60" },
  },
});
const sizes = flags.sizes.split(",").map(Number);
const args = [sizes, ...[flags.repeats, flags.deltas, flags["text-bytes"]].map(Number)];
if (args.flat().some((value) => !Number.isInteger(value) || value < 1))
  throw new Error("The options take whole numbers above zero");

const engine = { chromium, firefox, webkit }[flags.playwright ?? ""];
if (flags.playwright && !engine) throw new Error("--playwright takes chromium, firefox or webkit");

function buildPage() {
  const work = mkdtempSync(join(tmpdir(), "harmonia-replica-bench-"));
  try {
    const page = join(import.meta.dirname, "page.ts");
    execFileSync("bun", ["build", page, "--target=browser", `--outdir=${work}`]);
    return readFileSync(join(work, "page.js"));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
const script = buildPage();

const html = `<!doctype html><title>bench</title><h1>Replica benchmark</h1><p>Keep this window in front.</p>
<script type="module">
  import "/page.js";
  const post = (body) => fetch("/results", { method: "POST", body: JSON.stringify(body) });
  bench.runHere(...${JSON.stringify(args)}).then(post, (error) => post({ error: String(error) }));
</script>`;

type Results = Awaited<ReturnType<Bench["runHere"]>>;
async function measure() {
  const answer = Promise.withResolvers<Results>();
  const server = createServer((request, response) => {
    if (request.url === "/page.js")
      return response.writeHead(200, { "content-type": "text/javascript" }).end(script);
    if (request.url !== "/results")
      return response.writeHead(200, { "content-type": "text/html" }).end(html);
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      response.writeHead(204).end();
      const sent = JSON.parse(body);
      if (sent.error) answer.reject(new Error(sent.error));
      else answer.resolve(sent);
    });
  });
  const timeout = setTimeout(
    () => answer.reject(new Error("The browser sent no results")),
    TIMEOUT_MS,
  );
  let driven: Browser | undefined;
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    console.error(address);
    driven = await engine?.launch();
    await (await driven?.newPage())?.goto(address);
    if (flags.app) execFileSync("open", ["-a", flags.app, address]);
    return await answer.promise;
  } finally {
    clearTimeout(timeout);
    await driven?.close();
    server.close();
  }
}
const results = await measure();

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
const ms = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));

console.log(
  `${results.userAgent}${results.wasHidden ? "\nThe window was hidden: do not trust the times." : ""}`,
);
console.log("Times in ms, sizes in MB.\n");
console.log(
  "| Segments | Decode | Store | Load | Load, page blocked | One change | One change, page blocked | storage.estimate, stored once | storage.estimate, after the changes |",
);
console.log("| -- | -- | -- | -- | -- | -- | -- | -- | -- |");
for (const size of sizes) {
  const runs = results.runs.filter((run) => run.segments === size);
  const cells = [
    median(runs.map((run) => run.decodeMs)),
    median(runs.map((run) => run.storeMs)),
    median(runs.map((run) => run.load.ms)),
    median(runs.map((run) => run.load.blocked)),
    median(runs.flatMap((run) => run.changes.map((change) => change.ms))),
    median(runs.flatMap((run) => run.changes.map((change) => change.blocked))),
  ].map(ms);
  const storage = [runs[0].estimateAfterStore, runs[0].estimate];
  const estimates = storage.map((bytes) => (bytes / 1e6).toFixed(1));
  console.log(`| ${[size, ...cells, ...estimates].join(" | ")} |`);
}
