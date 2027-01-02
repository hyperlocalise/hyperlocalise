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
// Until the web app installs this package, the web app owns the tokens and `cn`, and this script
// copies them here. CI runs it with --check, so the two can't drift apart.
//
//   node scripts/sync-from-web.mjs [--check]
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import postcss from "postcss";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webSrc = path.resolve(packageDir, "../hyperlocalise-web/src");
const check = process.argv.includes("--check");

// Custom properties only the web app's own pages use.
const APP_ONLY_PROPERTIES = new Set([
  "--app-shell-header-height",
  "--animate-marquee",
  "--animate-marquee-vertical",
  "--animate-suggestion-flash",
]);

// The web app switches theme with a class, Iris with `data-theme`. The package supports both.
const THEME_SELECTORS = new Map([
  [":root, .light", ':root,\n.light,\n[data-theme="light"]'],
  [".dark", '.dark,\n[data-theme="dark"]'],
]);
const DARK_VARIANT = '(&:is(.dark *, [data-theme="dark"] *))';

const normalizeSelector = (selector) => selector.replace(/\s*,\s*/g, ", ").trim();

/** Which package file a top-level node of globals.css belongs to. Null stays in the web app. */
function targetFor(node) {
  if (node.type === "atrule") {
    if (node.name === "custom-variant" || node.name === "theme" || node.name === "utility") {
      return "theme";
    }
    if (node.name === "keyframes") return node.params === "skeleton-reveal" ? "theme" : null;
    if (node.name === "layer" && node.nodes && node.params === "base") return "base";
    return null;
  }
  if (node.type !== "rule") return null;

  const selector = normalizeSelector(node.selector);
  if (THEME_SELECTORS.has(selector)) return "theme";
  // Overlay layers and motion durations. The other `:root` rules have more selectors.
  if (selector === ":root") return "theme";
  if (selector === "html" || selector.includes(":dir(rtl)") || selector.startsWith("[lang=")) {
    return selector.includes(".") ? null : "base";
  }
  return null;
}

function splitGlobals(source) {
  const files = { theme: [], base: [] };
  let comments = [];

  for (const node of postcss.parse(source).nodes) {
    if (node.type === "comment") {
      comments.push(node);
      continue;
    }
    const target = targetFor(node);
    if (target) {
      const copy = node.clone();
      if (copy.type === "atrule" && copy.name === "custom-variant") {
        copy.params = `dark ${DARK_VARIANT}`;
      }
      if (copy.type === "rule") {
        copy.selector = THEME_SELECTORS.get(normalizeSelector(copy.selector)) ?? copy.selector;
      }
      copy.walkDecls((decl) => {
        if (APP_ONLY_PROPERTIES.has(decl.prop)) decl.remove();
      });
      copy.raws.before = "";
      // Only a comment directly above a rule describes it.
      const comment = comments.at(-1);
      const describes = comment && !node.raws.before.includes("\n\n");
      // PostCSS leaves the semicolon off a statement such as `@custom-variant`.
      const semicolon = copy.type === "atrule" && !copy.nodes ? ";" : "";
      files[target].push(
        `${describes ? `${comment.toString()}\n` : ""}${copy.toString()}${semicolon}`,
      );
    }
    comments = [];
  }
  return files;
}

const globals = readFileSync(path.join(webSrc, "app/globals.css"), "utf8");
const license = globals.slice(globals.indexOf("/*"), globals.indexOf("*/") + 2);
const generatedNote =
  "/* Generated from apps/hyperlocalise-web/src/app/globals.css by scripts/sync-from-web.mjs. */";
const { theme, base } = splitGlobals(globals);
if (theme.length === 0 || base.length === 0) {
  throw new Error("globals.css no longer has the rules this script copies");
}

const toCss = (rules) => `${[`${license}\n${generatedNote}`, ...rules].join("\n\n")}\n`;
const outputs = {
  "theme.css": toCss(theme),
  "base.css": toCss(base),
  "cn.ts": readFileSync(path.join(webSrc, "lib/primitives/cn.ts"), "utf8"),
};

// Format before comparing, so `vp check` and this script agree on the files.
const workDir = mkdtempSync(path.join(packageDir, "node_modules/.sync-"));
const stale = [];
try {
  const paths = Object.keys(outputs).map((name) => path.join(workDir, name));
  for (const [name, content] of Object.entries(outputs)) {
    writeFileSync(path.join(workDir, name), content);
  }
  execFileSync(path.join(packageDir, "node_modules/.bin/vp"), ["fmt", ...paths], {
    cwd: packageDir,
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (const name of Object.keys(outputs)) {
    const next = readFileSync(path.join(workDir, name), "utf8");
    const file = path.join(packageDir, "src", name);
    let current = "";
    try {
      current = readFileSync(file, "utf8");
    } catch {
      // The first run creates the file.
    }
    if (current === next) continue;
    stale.push(name);
    if (!check) writeFileSync(file, next);
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

if (check && stale.length > 0) {
  console.error(`Out of date with the web app: ${stale.join(", ")}. Run pnpm run sync:web.`);
  process.exit(1);
}
console.log(stale.length > 0 ? `Updated ${stale.join(", ")}` : "In sync with the web app");
