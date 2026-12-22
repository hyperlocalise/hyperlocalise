#!/usr/bin/env node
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
// Packs the package as npm would publish it, installs the tarball into an empty project, and checks
// that the modules, the theme files and the TypeScript declarations all resolve from there.
//
//   pnpm run build && pnpm run verify:pack
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workDir = mkdtempSync(path.join(tmpdir(), "hyperlocalise-ui-pack-"));
const run = (command, args, cwd) =>
  execFileSync(command, args, { cwd, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });

try {
  // pnpm pack applies publishConfig.exports; npm pack would not.
  run("pnpm", ["pack", "--pack-destination", workDir], packageDir);
  const tarball = readdirSync(workDir).find((name) => name.endsWith(".tgz"));
  if (!tarball) throw new Error("pnpm pack wrote no tarball");

  const files = run("tar", ["-tzf", path.join(workDir, tarball)], workDir)
    .split("\n")
    .filter(Boolean)
    .sort();
  console.log(`Packed ${tarball}:\n  ${files.join("\n  ")}`);
  for (const file of files) {
    if (file.startsWith("package/src/") || /\.(test|stories)\./.test(file)) {
      throw new Error(`The tarball must not include ${file}`);
    }
  }

  const projectDir = path.join(workDir, "project");
  mkdirSync(projectDir);
  writeFileSync(
    path.join(projectDir, "package.json"),
    JSON.stringify({ name: "verify-pack", private: true, type: "module" }),
  );
  run("npm", ["install", "--no-audit", "--no-fund", path.join(workDir, tarball)], projectDir);

  writeFileSync(
    path.join(projectDir, "check.mjs"),
    `
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cn } from "@hyperlocalise/ui/cn";

assert.equal(cn("z-popover", "z-50"), "z-50");
for (const file of ["theme.css", "base.css"]) {
  const url = import.meta.resolve("@hyperlocalise/ui/" + file);
  assert.ok(url.includes("/dist/"), url + " is not the built file");
  assert.ok(existsSync(fileURLToPath(url)), file + " is missing");
}
console.log("Modules and theme files load");
`,
  );
  process.stdout.write(run("node", ["check.mjs"], projectDir));

  writeFileSync(
    path.join(projectDir, "check.ts"),
    `
import { cn } from "@hyperlocalise/ui/cn";

const className: string = cn("a", ["b"]);
// @ts-expect-error cn returns a string
const wrong: number = cn("a");
void [className, wrong];
`,
  );
  writeFileSync(
    path.join(projectDir, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: "ESNext",
        moduleResolution: "bundler",
        target: "ES2022",
      },
      files: ["check.ts"],
    }),
  );
  run(path.join(packageDir, "node_modules/.bin/tsc"), ["-p", projectDir], projectDir);
  console.log("TypeScript declarations resolve");
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
