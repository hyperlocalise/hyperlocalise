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
import type { Page, Request } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { contentEditorSideBySidePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorWorkspaceViewMessages } from "@/components/content-editor/workspace/content-editor-workspace.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  seedLargeSourceFile,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
/** HL-1355's budget for opening a large file on the Docker stack. */
const OPEN_BUDGET_MS = 10_000;
const STRING_COUNT = 5_000;
/** The editor's page of strings. */
const PAGE_SIZE = 50;
const QUEUE_PATH = "/files/detail/cat/queue";
/** How long scrolling may take to show the next page. */
const NEXT_PAGE_MS = 30_000;
/** The one untranslated string, near the end of the file. */
const NEAR_END = 4_990;

/** Whether this is the editor asking for a page of strings after the first. */
function isLaterPage(request: Request) {
  const url = new URL(request.url());
  return (
    request.method() === "GET" &&
    url.pathname.endsWith(QUEUE_PATH) &&
    Number(url.searchParams.get("offset") ?? "0") > 0
  );
}

/** Scrolls the grid of strings to its bottom, as far as the rows loaded so far go. */
async function scrollGridToBottom(page: Page) {
  await page
    .locator("[data-segment-row]")
    .first()
    .evaluate((row) => {
      let element: HTMLElement | null = row.parentElement;
      while (element) {
        const { overflowY } = getComputedStyle(element);
        if (
          (overflowY === "auto" || overflowY === "scroll") &&
          element.scrollHeight > element.clientHeight
        ) {
          element.scrollTop = element.scrollHeight;
          return;
        }
        element = element.parentElement;
      }
      throw new Error("The grid of strings has no scrolling container");
    });
}

/**
 * Scrolls the grid to its bottom until the editor asks for the next page, and stops there: more
 * scrolling once that page is in would carry its first rows out of view again.
 */
async function scrollUntilNextPage(page: Page) {
  let asked = false;
  const nextPage = page
    .waitForRequest(isLaterPage, { timeout: NEXT_PAGE_MS })
    .finally(() => (asked = true));
  while (!asked) {
    await scrollGridToBottom(page);
    await Promise.race([nextPage.catch(() => undefined), page.waitForTimeout(250)]);
  }
  return nextPage;
}

/** The counter beside the file name: `1 / 5000`. */
function counter(page: Page, position: number, total: number) {
  return page.getByText(
    uiText(contentEditorSideBySidePanelMessages.segmentPosition, { position, total }),
    { exact: true },
  );
}

describe("the content editor on a large file", () => {
  useE2eBrowser();

  it(
    "opens 5,000 strings in budget, loads pages on scroll, and finds a string near the end with Mod+Shift+Down",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Large file E2E");
      const file = await seedLargeSourceFile(project, STRING_COUNT, [NEAR_END]);

      // The first visit asks for a layout; time a reload, which opens the editor as people do.
      await openContentEditor(page, project, file.sourcePath);
      const started = Date.now();
      await page.reload({ waitUntil: "domcontentloaded" });
      await editorRow(page, file.sourceText(1)).waitFor({
        state: "visible",
        timeout: OPEN_BUDGET_MS,
      });
      expect(Date.now() - started).toBeLessThan(OPEN_BUDGET_MS);
      await counter(page, 1, STRING_COUNT).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page
        .getByText(
          uiText(contentEditorSideBySidePanelMessages.stringCount, { count: STRING_COUNT }),
          { exact: true },
        )
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Scrolling to the bottom of the first page asks for the next one, whose rows join the list.
      await scrollUntilNextPage(page);
      await editorRow(page, file.sourceText(PAGE_SIZE + 1)).waitFor({
        state: "attached",
        timeout: NEXT_PAGE_MS,
      });
      // Scrolling does not move the open string: the counter still counts every string.
      await counter(page, 1, STRING_COUNT).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Mod+Shift+Down, pressed outside the translation box, looks for the one untranslated
      // string. It is too far down to load every row before it, so the editor says how far, and
      // offers to list the untranslated strings instead.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
      const notice = page.locator("[data-sonner-toast]").filter({
        hasText: uiText(contentEditorWorkspaceViewMessages.nextUntranslatedTooFar, {
          count: NEAR_END - 2 * PAGE_SIZE,
        }),
      });
      await notice
        .getByRole("button", {
          name: uiText(contentEditorWorkspaceViewMessages.nextUntranslatedShowAll),
        })
        .click({ timeout: UI_TIMEOUT_MS });
      await editorRow(page, file.sourceText(NEAR_END)).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await counter(page, 1, 1).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );
});
