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
const { beforeEach } = await import("./addon/preview.js");
const stories = await (await fetch("./stories.json")).json();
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

/** Every file of a built Storybook with these stories, by path, as `storybook build` leaves them. */
export async function storybookFiles(
  stories: Record<string, Story>,
): Promise<Record<string, string>> {
  const addonModules = await Promise.all(
    ["preview", "parameters", "state"].map(async (name) => {
      const source = await readFile(path.join(ADDON_SOURCE, `${name}.ts`), "utf8");
      // A browser needs the full name of each module.
      const code = stripTypeScriptTypes(source).replaceAll(/(from "\.\/\w+)(?=")/g, "$1.js");
      return [`addon/${name}.js`, code] as const;
    }),
  );
  const entries = Object.entries(stories).map(([id, { title, name }]) => [
    id,
    { id, title, name, type: "story" },
  ]);
  return {
    "index.json": JSON.stringify({ v: 5, entries: Object.fromEntries(entries) }),
    "stories.json": JSON.stringify(stories),
    "iframe.html": `<!DOCTYPE html><html lang="en-US"><body><div id="storybook-root"></div><script type="module">${CANVAS_SCRIPT}</script></body></html>`,
    ...Object.fromEntries(addonModules),
  };
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
};

/** Serves a Storybook with these stories, by ID, to the pages of this page's context. */
export async function serveStorybook(page: Page, stories: Record<string, Story>) {
  const files = await storybookFiles(stories);
  await page.route(`${STORYBOOK_URL}/**`, async (route) => {
    const file = new URL(route.request().url()).pathname.slice(1);
    const body = files[file];
    if (body === undefined) return route.fulfill({ status: 404 });
    return route.fulfill({ contentType: CONTENT_TYPES[path.extname(file)], body });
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
