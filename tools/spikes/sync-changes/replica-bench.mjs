// HL-1094 spike: loads snapshot-<n>.json files (from TestSnapshotSize) into IndexedDB in
// Chromium and records load time, size on disk, storage estimate, heap, and cold read time.
// Usage: node replica-bench.mjs <dir with snapshot-*.json>. Throwaway.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = process.argv[2];
const files = readdirSync(dir)
  .filter((name) => /^snapshot-\d+\.json$/.test(name))
  .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));

// IndexedDB needs a real origin, so serve a blank page and the payloads over HTTP.
const server = createServer((req, res) => {
  if (req.url === "/") {
    res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>bench</title>");
    return;
  }
  const name = req.url.slice(1);
  if (!files.includes(name)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": "application/json" }).end(readFileSync(join(dir, name)));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

function du(path) {
  return Number(execFileSync("du", ["-sb", path]).toString().split("\t")[0]);
}

const results = [];
for (const file of files) {
  const segments = Number(file.match(/\d+/)[0]);
  const profile = mkdtempSync(join(tmpdir(), "replica-"));
  const context = await chromium.launchPersistentContext(profile, {
    args: ["--enable-precise-memory-info", "--js-flags=--expose-gc"],
  });
  const page = await context.newPage();
  await page.goto(origin);
  const idbDir = join(profile, "Default", "IndexedDB");
  const before = du(profile);

  const load = await page.evaluate(async (url) => {
    const t0 = performance.now();
    const rows = await (await fetch(url)).json();
    const t1 = performance.now();
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open("replica", 1);
      open.onupgradeneeded = () => {
        const keys = open.result.createObjectStore("keys", { keyPath: "keyId" });
        keys.createIndex("position", "position");
        open.result.createObjectStore("translations", { keyPath: "translationId" });
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    // One transaction per 5,000 rows, as a client would apply a streamed snapshot.
    for (let i = 0; i < rows.length; i += 5000) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(["keys", "translations"], "readwrite");
        for (const r of rows.slice(i, i + 5000)) {
          tx.objectStore("keys").put({
            keyId: r.keyId, key: r.key, sourceText: r.sourceText, context: r.context,
            maxLength: r.maxLength, position: r.position,
          });
          if (r.translationId) {
            tx.objectStore("translations").put({
              translationId: r.translationId, keyId: r.keyId, text: r.text, status: r.status, version: r.version,
            });
          }
        }
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    }
    const t2 = performance.now();
    db.close();
    const estimate = await navigator.storage.estimate();
    return { fetchParse: t1 - t0, write: t2 - t1, estimate: estimate.usage };
  }, `${origin}/${file}`);

  // Cold read: a fresh page reads the whole replica back, as the editor would on open.
  await page.reload();
  const read = await page.evaluate(async () => {
    globalThis.gc?.();
    const heapBefore = performance.memory.usedJSHeapSize;
    const t0 = performance.now();
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open("replica", 1);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const getAll = (store) => new Promise((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const [keys, translations] = await Promise.all([getAll("keys"), getAll("translations")]);
    const byKey = new Map(translations.map((t) => [t.keyId, t]));
    const joined = keys.map((k) => ({ ...k, translation: byKey.get(k.keyId) }));
    const t1 = performance.now();
    globalThis.gc?.();
    const heapAfter = performance.memory.usedJSHeapSize;
    globalThis.__keep = joined;
    // The first 100 rows by position: what a windowed editor needs to paint.
    const t2 = performance.now();
    await new Promise((resolve) => {
      const req = db.transaction("keys").objectStore("keys").index("position").getAll(IDBKeyRange.bound(1, 100));
      req.onsuccess = resolve;
    });
    const t3 = performance.now();
    return { readAll: t1 - t0, heap: heapAfter - heapBefore, firstWindow: t3 - t2 };
  });
  await context.close();
  const disk = du(idbDir);
  results.push({ segments, ...load, ...read, disk, profileGrowth: du(profile) - before });
  rmSync(profile, { recursive: true, force: true });
}
server.close();

const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
const ms = (value) => `${Math.round(value)} ms`;
console.log("| Segments | Fetch + parse | IndexedDB write | On disk | storage.estimate | Cold read all | Heap after read | First 100 by position |");
console.log("| -- | -- | -- | -- | -- | -- | -- | -- |");
for (const r of results) {
  console.log(`| ${r.segments} | ${ms(r.fetchParse)} | ${ms(r.write)} | ${mb(r.disk)} | ${mb(r.estimate)} | ${ms(r.readAll)} | ${mb(r.heap)} | ${ms(r.firstWindow)} |`);
}
