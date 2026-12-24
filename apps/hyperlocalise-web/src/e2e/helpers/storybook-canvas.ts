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
 * A Storybook canvas (`iframe.html`) with our Storybook addon in it. The addon is its own code. Only
 * Storybook is played here: its channel, its render phases, and the stories.
 */
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";

import type { Page } from "playwright";

import type {
  HyperlocaliseParameters,
  HyperlocaliseStorySettings,
} from "../../../../storybook-addon/src/parameters";
import type { PreviewNode } from "./preview-bundle";

export const STORYBOOK_URL = "http://storybook.e2e.test";
const ADDON_SOURCE = path.resolve(import.meta.dirname, "../../../../storybook-addon/src");

export type Story = {
  title: string;
  name: string;
  html: string;
  /** `parameters.hyperlocalise`. Unknown, since a story can have it wrong. */
  hyperlocalise?: HyperlocaliseParameters | Record<string, unknown>;
  /** The story throws this while it renders. */
  throws?: string;
};

/** Renders the story in the address, in the order Storybook does: prepare, `beforeEach`, render. */
const CANVAS_SCRIPT = `
const listeners = {};
const emit = (event, ...args) => (listeners[event] ?? []).forEach((listener) => listener(...args));
globalThis.__STORYBOOK_ADDONS_CHANNEL__ = {
  on: (event, listener) => (listeners[event] ??= []).push(listener),
};
const { beforeEach } = await import("/addon/preview");
const stories = await (await fetch("/stories.json")).json();
const id = new URLSearchParams(location.search).get("id");
const { title, name, html, hyperlocalise, throws } = stories[id];
const phase = (newPhase) => emit("storyRenderPhaseChanged", { newPhase, storyId: id });
phase("preparing");
phase("loading");
beforeEach({ id, title, name, viewMode: "story", parameters: { hyperlocalise } });
phase("rendering");
if (throws) {
  emit("storyThrewException", new Error(throws));
  phase("errored");
} else {
  document.getElementById("storybook-root").innerHTML = html;
  phase("completed");
}
`;

/** Serves a Storybook with these stories, by ID, to the pages of this page's context. */
export async function serveStorybook(page: Page, stories: Record<string, Story>) {
  await page.route(`${STORYBOOK_URL}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/iframe.html") {
      return route.fulfill({
        contentType: "text/html",
        body: `<!DOCTYPE html><html lang="en-US"><body><div id="storybook-root"></div><script type="module">${CANVAS_SCRIPT}</script></body></html>`,
      });
    }
    if (pathname === "/stories.json") return route.fulfill({ json: stories });
    const [, folder, module] = pathname.split("/");
    if (folder !== "addon") return route.fulfill({ status: 404 });
    const source = await readFile(path.join(ADDON_SOURCE, `${path.basename(module!)}.ts`), "utf8");
    return route.fulfill({
      contentType: "text/javascript",
      body: stripTypeScriptTypes(source),
    });
  });
}

/** The strings a rendered story shows, found the way its settings tell a capture runner to. */
export async function storyNodes(
  page: Page,
  { bindings, keyAttribute, sourcePathAttribute, sourcePath }: HyperlocaliseStorySettings,
): Promise<PreviewNode[]> {
  const marked = await page.locator(`[${keyAttribute}]`).evaluateAll(
    (elements, [key, file]) =>
      elements.map((element) => ({
        key: element.getAttribute(key!)!,
        text: element.textContent,
        sourcePath: element.getAttribute(file!),
      })),
    [keyAttribute, sourcePathAttribute],
  );
  const bound = await Promise.all(
    bindings.map(async (binding) => ({
      key: binding.key,
      text: await page.locator(binding.selector).textContent(),
      sourcePath: binding.sourcePath,
    })),
  );
  return [...marked, ...bound].map((node, index) => ({
    id: `n${index + 1}`,
    key: node.key,
    text: node.text ?? "",
    sourcePath: node.sourcePath ?? sourcePath ?? undefined,
  }));
}
