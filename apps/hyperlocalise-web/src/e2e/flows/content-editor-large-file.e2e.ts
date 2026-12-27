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
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { listSizeMessages } from "../../packages/content-editor/filtering-strings/list-size.messages";
import { sideBySideMessages } from "../../packages/content-editor/editing-side-by-side/side-by-side.messages";
import { contentEditorWorkspaceViewMessages } from "@/components/content-editor/workspace/content-editor-workspace.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { selectionResult } from "../helpers/done-mark";
import {
  editorRow,
  openContentEditor,
  scrollUntilNextPage,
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
/** How long scrolling may take to show the next page. */
const NEXT_PAGE_MS = 30_000;
/** The one untranslated string, near the end of the file. */
const NEAR_END = 4_990;

/** The counter beside the file name: `1 / 5000`. */
function counter(page: Page, position: number, total: number) {
  return page.getByText(uiText(sideBySideMessages.segmentPosition, { position, total }), {
    exact: true,
  });
}

describe("the content editor on a large file", () => {
  useE2eBrowser();

  // @journey editor.open.large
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
        .getByText(uiText(listSizeMessages.strings, { count: STRING_COUNT }), { exact: true })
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
      // How far depends on how many pages scrolling has loaded by now.
      const pages = [2, 3, 4].map((loaded) =>
        uiText(contentEditorWorkspaceViewMessages.nextUntranslatedTooFar, {
          count: NEAR_END - loaded * PAGE_SIZE,
        }),
      );
      const notice = selectionResult(page, new RegExp(pages.join("|")));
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
