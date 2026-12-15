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
import { readFile } from "node:fs/promises";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium, type Browser, type Page } from "playwright";
import { compile } from "tailwindcss";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import { Box } from "./box";
import { Column } from "./column";
import { Columns, type ColumnsCollapseBelow } from "./columns";
import { Row } from "./row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

let browser: Browser;
let page: Page;

// Compile the actual rendered utilities with Tailwind's production theme, rather
// than duplicating layout rules in a test stylesheet. No app server is needed.
async function mount(element: React.ReactElement, width: number) {
  const markup = renderToStaticMarkup(element);
  const theme = await readFile(new URL(import.meta.resolve("tailwindcss/theme.css")), "utf8");
  const compiler = await compile(`${theme}\n@tailwind utilities;`);
  const candidates = Array.from(markup.matchAll(/class="([^"]*)"/g)).flatMap((match) =>
    match[1]!.replaceAll("&gt;", ">").replaceAll("&amp;", "&").split(" "),
  );
  const css = compiler.build(candidates);
  await page.setViewportSize({ width, height: 800 });
  await page.setContent(
    `<style>body { margin: 0; } * { box-sizing: border-box; } ${css}</style>${markup}`,
  );
}

async function columnLayout() {
  return page.locator('[data-slot="columns"]').evaluate((parent) => ({
    width: parent.getBoundingClientRect().width,
    gap: Number.parseFloat(getComputedStyle(parent).gap),
    direction: getComputedStyle(parent).flexDirection,
    children: Array.from(parent.children).map((child) => ({
      width: child.getBoundingClientRect().width,
      height: child.getBoundingClientRect().height,
      top: child.getBoundingClientRect().top,
      left: child.getBoundingClientRect().left,
      basis: getComputedStyle(child).flexBasis,
    })),
  }));
}

beforeAll(async () => {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  page = await browser.newPage();
});
afterAll(async () => {
  await browser?.close();
});

describe("computed layout in Chromium", () => {
  for (const [collapseBelow, breakpoint] of [
    ["small", 640],
    ["medium", 768],
    ["large", 1024],
  ] as const) {
    for (const widths of [
      ["1/2", "1/2"],
      ["1/3", "2/3"],
    ] as const) {
      it(`${widths.join(" + ")} collapses below ${collapseBelow} without a vertical fractional basis`, async () => {
        const layout = (
          <div style={{ height: 600 }}>
            <Columns
              spacing="3u"
              height="full"
              alignY="stretch"
              align="start"
              collapseBelow={collapseBelow satisfies ColumnsCollapseBelow}
            >
              <Column width={widths[0]}>
                <div style={{ height: 70 }}>Source pane</div>
              </Column>
              <Column width={widths[1]}>
                <div style={{ height: 110 }}>Translation pane</div>
              </Column>
            </Columns>
          </div>
        );
        await mount(layout, breakpoint);
        const horizontal = await columnLayout();
        expect(horizontal.direction).toBe("row");
        expect(horizontal.gap).toBe(24);
        const available = horizontal.width - horizontal.gap;
        expect(horizontal.children[0]!.width).toBeCloseTo(
          available * (widths[0] === "1/2" ? 1 / 2 : 1 / 3),
          1,
        );
        expect(horizontal.children[1]!.width).toBeCloseTo(
          available * (widths[1] === "1/2" ? 1 / 2 : 2 / 3),
          1,
        );
        expect(horizontal.children[1]!.left - horizontal.children[0]!.width).toBeCloseTo(24, 1);
        expect(horizontal.children[0]!.height).toBe(600);
        await page.setViewportSize({ width: breakpoint - 1, height: 800 });
        const vertical = await columnLayout();
        expect(vertical.direction).toBe("column");
        for (const child of vertical.children) {
          expect(child.width).toBe(vertical.width);
          expect(child.basis).toBe("auto");
        }
        expect(vertical.children[0]!.height).toBe(70);
        expect(vertical.children[1]!.height).toBe(110);
        expect(vertical.children[1]!.top - vertical.children[0]!.top - 70).toBe(24);
      });
    }
  }

  it("preserves content and fluid column sizing", async () => {
    await mount(
      <Columns spacing="2u">
        <Column width="content">
          <div style={{ width: 120 }}>Tools</div>
        </Column>
        <Column width="fluid">Editor</Column>
      </Columns>,
      900,
    );
    const layout = await columnLayout();
    expect(layout.children[0]!.width).toBe(120);
    expect(layout.children[1]!.width).toBe(764);
  });

  it("wraps badges and filter actions with long localized labels without overflow", async () => {
    const longLabel = "Inhaltsverwaltung und Übersetzungsautomatisierung";
    await mount(
      <Box>
        <Row spacing="1u" width="content" wrap="wrap" alignX="start" alignY="center">
          <Badge className="h-auto min-h-5">{longLabel}</Badge>
          <Badge className="h-auto min-h-5">Demnächst verfügbar</Badge>
        </Row>
        <Row spacing="1u" width="content" wrap="wrap" alignX="start" alignY="center">
          <Button className="h-auto min-h-8">{longLabel}</Button>
          <Button className="h-auto min-h-8">Alle Integrationen</Button>
        </Row>
        <Row spacing="1u" width="content">
          <span>Short</span>
        </Row>
      </Box>,
      240,
    );
    for (const row of await page.locator('[data-slot="row"]').all()) {
      expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
    }
    const rows = page.locator('[data-slot="row"]');
    for (const index of [0, 1]) {
      const row = rows.nth(index);
      expect(await row.evaluate((element) => getComputedStyle(element).gap)).toBe("8px");
      const children = await row.locator(":scope > *").all();
      expect((await children[1]!.boundingBox())!.y).toBeGreaterThan(
        (await children[0]!.boundingBox())!.y,
      );
    }
    expect((await rows.nth(2).boundingBox())!.width).toBeLessThan(240);
  });
});
