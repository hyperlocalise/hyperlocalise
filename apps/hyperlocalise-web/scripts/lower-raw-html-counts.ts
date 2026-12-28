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
 * Lowers the counts in oxlint-plugin/raw-html-counts to the raw tags each file has now, and
 * drops files that have none left or are gone. It never raises a count or adds a file.
 *
 *   vp run lint:lower-raw-html-counts
 */
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  RAW_HTML_COUNTS_FOLDER,
  readRawHtmlCounts,
  readRawHtmlCountsLists,
  type RawHtmlCounts,
} from "../oxlint-plugin/raw-html-counts";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

const before = readRawHtmlCounts(rootDir);
for (const [name, counts] of readRawHtmlCountsLists(rootDir)) {
  const lowered: RawHtmlCounts = {};
  for (const [file, count] of Object.entries(counts)) {
    const now = Math.min(count, current.get(file) ?? 0);
    if (now > 0) lowered[file] = now;
  }
  const list = path.join(rootDir, RAW_HTML_COUNTS_FOLDER, name);
  if (Object.keys(lowered).length === 0) rmSync(list);
  else writeFileSync(list, `${JSON.stringify(lowered, null, 2)}\n`);
}

const total = (counts: RawHtmlCounts) =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);
console.log(
  `Raw tags allowed in older files: ${total(before)} before, ${total(readRawHtmlCounts(rootDir))} now.`,
);
