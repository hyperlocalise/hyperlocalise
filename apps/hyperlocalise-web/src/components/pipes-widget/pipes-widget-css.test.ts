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
// @vitest-environment node
import { readFile } from "node:fs/promises";

import postcss, { type AtRule } from "postcss";
import { beforeAll, describe, expect, it } from "vite-plus/test";

import {
  generatePipesWidgetCss,
  isScopedToWidget,
  PIPES_WIDGET_CSS_PATH,
} from "../../../scripts/generate-pipes-widget-css";

describe("Pipes widget stylesheet", () => {
  let committed: string;

  beforeAll(async () => {
    committed = await readFile(PIPES_WIDGET_CSS_PATH, "utf8");
  });

  it("matches the installed Radix Themes and WorkOS Widgets versions", async () => {
    const upToDate = (await generatePipesWidgetCss()) === committed;
    expect(upToDate, "Run `vp run generate:pipes-widget-css` and commit the result").toBe(true);
  });

  it("does not make the widget as tall as the window", () => {
    expect(committed).not.toMatch(/min-height: 100d?vh/);
  });

  it("has no selector that matches outside the widget", () => {
    const globalSelectors: string[] = [];
    postcss.parse(committed).walkRules((rule) => {
      if ((rule.parent as AtRule).name === "keyframes") {
        return;
      }
      globalSelectors.push(...rule.selectors.filter((selector) => !isScopedToWidget(selector)));
    });
    expect(globalSelectors).toEqual([]);
  });

  it.each([
    ".rt-Button",
    ".rt-Inset > * + p",
    ":where(.dark) :where(.radix-themes)",
    ":where(.radix-themes, .radix-themes *)[data-radius]",
  ])("accepts %s", (selector) => {
    expect(isScopedToWidget(selector)).toBe(true);
  });

  it.each([
    ":root",
    ".radix-themes + main",
    ".radix-themes ~ main p",
    ":root:has(.radix-themes)",
    "button:not(.rt-Button)",
    ":is(.rt-Button, button)",
  ])("rejects %s", (selector) => {
    expect(isScopedToWidget(selector)).toBe(false);
  });
});
