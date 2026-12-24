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
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// oxlint comes in through vite-plus, so resolve it from there.
const oxlintBin = join(
  dirname(
    createRequire(createRequire(import.meta.url).resolve("vite-plus/package.json")).resolve(
      "oxlint/package.json",
    ),
  ),
  "bin",
  "oxlint",
);
const pluginPath = fileURLToPath(new URL("../index.ts", import.meta.url));

/** The reports of `hyperlocalise/<rule>` for `source` in a file at `path`, one per line. */
export function lint(rule: string, source: string, options?: object, path = "example.tsx") {
  const dir = mkdtempSync(join(tmpdir(), "hl-oxlint-"));
  try {
    const file = join(dir, path);
    mkdirSync(dirname(file), { recursive: true });
    const config = join(dir, ".oxlintrc.json");
    writeFileSync(file, source);
    writeFileSync(
      config,
      JSON.stringify({
        jsPlugins: [pluginPath],
        rules: { [`hyperlocalise/${rule}`]: options ? ["error", options] : "error" },
      }),
    );
    const result = spawnSync(
      process.execPath,
      [oxlintBin, "-c", config, "--format", "unix", file],
      { cwd: dir, encoding: "utf8" },
    );
    if (result.status !== 0 && result.status !== 1) {
      throw new Error(`oxlint exited ${result.status}: ${result.stderr || result.stdout}`);
    }
    return result.stdout.split("\n").filter((line) => line.includes(`(${rule})`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
