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
 * Lowers the counts in oxlint-plugin/raw-html-counts.json to the raw tags each file has now, and
 * drops files that have none left or are gone. It never raises a count or adds a file.
 *
 *   vp run lint:lower-raw-html-counts
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const countsPath = path.join(rootDir, "oxlint-plugin/raw-html-counts.json");

const result = spawnSync("vp", ["lint", "--format", "json"], {
  cwd: rootDir,
  encoding: "utf8",
  env: { ...process.env, RAW_HTML_REPORT_ALL: "1" },
  maxBuffer: 256 * 1024 * 1024,
});
const jsonStart = result.stdout?.search(/^\{/mu) ?? -1;
if (jsonStart === -1) {
  throw new Error(`vp lint gave no report: ${result.error?.message ?? result.stderr}`);
}
const report = JSON.parse(result.stdout.slice(jsonStart)) as {
  diagnostics: { code?: string; filename: string }[];
};

const current = new Map<string, number>();
for (const { code, filename } of report.diagnostics) {
  if (code === "hyperlocalise(no-raw-html)") {
    current.set(filename, (current.get(filename) ?? 0) + 1);
  }
}

const before = JSON.parse(readFileSync(countsPath, "utf8")) as Record<string, number>;
const after: Record<string, number> = {};
for (const [file, count] of Object.entries(before)) {
  const lowered = Math.min(count, current.get(file) ?? 0);
  if (lowered > 0) after[file] = lowered;
}
writeFileSync(countsPath, `${JSON.stringify(after, null, 2)}\n`);

const total = (counts: Record<string, number>) =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);
console.log(`Raw tags allowed in older files: ${total(before)} before, ${total(after)} now.`);
