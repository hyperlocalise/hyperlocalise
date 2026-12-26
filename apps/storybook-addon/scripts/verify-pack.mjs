#!/usr/bin/env node
// Packs the addon as npm would publish it, installs the tarball into an empty project, and
// checks that ESM, CommonJS, the `./preview` entry and the TypeScript declarations all load.
//
//   pnpm run build && pnpm run verify:pack
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workDir = mkdtempSync(path.join(tmpdir(), "hyperlocalise-storybook-pack-"));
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
    if (file.startsWith("package/src/") || file.includes(".test.")) {
      throw new Error(`The tarball must not include ${file}`);
    }
  }

  const projectDir = path.join(workDir, "project");
  run("mkdir", ["-p", projectDir], workDir);
  writeFileSync(
    path.join(projectDir, "package.json"),
    JSON.stringify({ name: "verify-pack", private: true, type: "module" }),
  );
  // The storybook peer is not needed to load the addon's modules.
  run(
    "npm",
    [
      "install",
      "--no-audit",
      "--no-fund",
      "--omit=peer",
      "--legacy-peer-deps",
      path.join(workDir, tarball),
    ],
    projectDir,
  );

  const installed = JSON.parse(
    readFileSync(
      path.join(projectDir, "node_modules/@hyperlocalise/storybook/package.json"),
      "utf8",
    ),
  );
  if (JSON.stringify(installed.exports).includes("./src/")) {
    throw new Error("The published exports still point at src/");
  }

  writeFileSync(
    path.join(projectDir, "check.mjs"),
    `
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as addon from "@hyperlocalise/storybook";
import * as preview from "@hyperlocalise/storybook/preview";

const require = createRequire(import.meta.url);
const cjs = require("@hyperlocalise/storybook");
const cjsPreview = require("@hyperlocalise/storybook/preview");

assert.equal(typeof addon.resolveStorySettings, "function");
assert.equal(typeof addon.waitForStorySettings, "function");
assert.equal(typeof preview.beforeEach, "function");
assert.equal(typeof cjs.resolveStorySettings, "function");
assert.equal(typeof cjsPreview.beforeEach, "function");
assert.equal(globalThis[addon.STATE_GLOBAL].version, 1);
const result = addon.resolveStorySettings({ id: "a--b", title: "A", name: "B" }, { viewports: [375] });
assert.equal(result.ok, true);
console.log("ESM and CommonJS entries load");
`,
  );
  process.stdout.write(run("node", ["check.mjs"], projectDir));

  writeFileSync(
    path.join(projectDir, "check.ts"),
    `
import {
  defineHyperlocaliseParameters,
  waitForStorySettings,
  type HyperlocaliseParameters,
  type HyperlocaliseStorySettings,
} from "@hyperlocalise/storybook";
import previewAnnotations from "@hyperlocalise/storybook/preview";

const parameters: HyperlocaliseParameters = defineHyperlocaliseParameters({
  viewports: [375, 768, 1440],
  bindings: { "checkout.pay": "[data-testid='pay-button']" },
});
// @ts-expect-error viewports must be numbers or { width, height }
const wrong: HyperlocaliseParameters = { viewports: ["wide"] };
declare const settings: HyperlocaliseStorySettings;
const width: number = settings.viewports[0]!.width;
void [parameters, wrong, width, waitForStorySettings, previewAnnotations.beforeEach];
`,
  );
  writeFileSync(
    path.join(projectDir, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: "NodeNext",
        moduleResolution: "NodeNext",
        target: "ES2022",
        lib: ["ES2022", "DOM"],
        skipLibCheck: false,
        noUncheckedIndexedAccess: true,
      },
      files: ["check.ts"],
    }),
  );
  run(path.join(packageDir, "node_modules/.bin/tsc"), ["-p", projectDir], projectDir);
  console.log("TypeScript declarations resolve");
  console.log("Packed artifact verified");
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
