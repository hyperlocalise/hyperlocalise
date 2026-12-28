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
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CommandHandlerContext, CommandResponse } from "@vercel/sandbox-mock";

import { copyFromSandbox, copyToSandbox, runInContainer } from "./hyperlocalise-cli";

const AUDIT_FOLDER = "/tmp/hl-audit-browser";
const RENDER_SCRIPT = `${AUDIT_FOLDER}/render.cjs`;
/** Where production's sandbox image has Playwright, and the stand-in for it. */
const PLAYWRIGHT = "/tmp/hyperlocalise-browser-runtime/node_modules/playwright";
const PLAYWRIGHT_STAND_IN = join(process.cwd(), "src/e2e/sandbox/page-reader.cjs");

/** Whether a script asks if the sandbox image has a browser. */
export function checksForBrowser(script: string) {
  return script.includes("browser_runtime_missing");
}

export function rendersPages(script: string) {
  return script.includes(RENDER_SCRIPT);
}

/**
 * Runs the website audit's own script for a mock sandbox, in this container. page-reader.cjs takes
 * Playwright's place: it reads each page without running it, and draws it only to measure its layout.
 */
export async function renderPages({ exec }: CommandHandlerContext): Promise<CommandResponse> {
  if (!exec) {
    throw new Error("the sandbox mock did not provide exec");
  }
  const root = await mkdtemp(join(tmpdir(), "audit-e2e-"));
  try {
    const before = await copyFromSandbox(exec, root, [AUDIT_FOLDER]);
    const script = join(root, RENDER_SCRIPT);
    const source = await readFile(script, "utf8");
    await writeFile(
      script,
      source
        .replaceAll(PLAYWRIGHT, PLAYWRIGHT_STAND_IN)
        .replaceAll(AUDIT_FOLDER, root + AUDIT_FOLDER),
    );
    const result = await runInContainer(process.execPath, [script], {
      env: { ...process.env, NODE_OPTIONS: "" },
    });
    await writeFile(script, source);
    // The manifest names the page files by where the script wrote them.
    const manifest = join(root, AUDIT_FOLDER, "manifest.json");
    const pages = await readFile(manifest, "utf8").catch(() => null);
    if (pages !== null) {
      await writeFile(manifest, pages.replaceAll(root, ""));
    }
    await copyToSandbox(exec, root, before, [AUDIT_FOLDER]);
    return result;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
