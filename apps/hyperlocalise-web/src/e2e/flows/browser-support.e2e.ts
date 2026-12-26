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
 * HL-1941: the clipboard and the size of dialogs, which browsers handle in their own ways. Like the main flow, which
 * downloads a file too, run it in every browser: `E2E_BROWSER=firefox` or `E2E_BROWSER=webkit`.
 */
import { describe, expect, it, vi } from "vite-plus/test";

import { importTranslationsDialogMessages } from "@/packages/files/importing-translations/import-translations-dialog.messages";
import { projectFilesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { contentEditorSegmentActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { stringsToolbarMessages } from "../../packages/content-editor/using-toolbar/strings-toolbar.messages";

import { getE2ePage, loginAsAdmin, openDialog, useE2eBrowser } from "../fixtures/browser";
import {
  SAVED,
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  rowText,
  rowTextBox,
  saveRowDraft,
} from "../helpers/content-editor-fixture";
import { openFilesPage } from "../helpers/project-files";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT = 180_000;
const TEXT = "Déjà payé, à bientôt 🎉";

describe("browser support", () => {
  useE2eBrowser();

  // @journey home.safari > home.firefox > editor.type.keyboard
  it(
    "copies and pastes a translation, and copies a link to a string",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { project, file } = await provisionEditorFixture(await loginAsAdmin(page), [
        { key: "paid", sourceText: "Already paid", text: TEXT },
        { key: "thanks", sourceText: "Thank you" },
      ]);
      await openContentEditor(page, project, file.sourcePath);

      const paid = editorRow(page, "Already paid");
      await openRow(paid);
      await rowTextBox(paid).click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("ControlOrMeta+c");
      const thanks = editorRow(page, "Thank you");
      await openRow(thanks);
      await rowTextBox(thanks).click();
      await page.keyboard.press("ControlOrMeta+v");
      await expect.poll(() => rowText(thanks), SAVED).toBe(TEXT);
      expect((await saveRowDraft(page, thanks)).status()).toBe(200);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).thanks).toEqual({
          text: TEXT,
          status: "draft",
        });
      }, SAVED);

      // Chromium without a window refuses what a page copies, unless it has the permission. Firefox
      // and WebKit have no such permission.
      if (page.context().browser()?.browserType().name() === "chromium") {
        await page.context().grantPermissions(["clipboard-write"]);
      }
      await chooseStringAction(page, thanks, contentEditorSegmentActionsMessages.copyLink);
      await page
        .getByText(uiText(contentEditorSegmentActionsMessages.linkCopied), { exact: true })
        .waitFor({ state: "visible" });
      const search = page.getByLabel(uiText(stringsToolbarMessages.searchAria));
      await search.click();
      await page.keyboard.press("ControlOrMeta+v");
      await expect.poll(() => search.inputValue(), SAVED).toContain("segment=thanks");
    },
  );

  // @journey home.safari > home.firefox
  it("shows a dialog that is only as tall as its content", { timeout: TEST_TIMEOUT }, async () => {
    const page = getE2ePage();
    const { project, file } = await provisionEditorFixture(await loginAsAdmin(page), [
      { key: "paid", sourceText: "Already paid", text: TEXT },
    ]);
    await openFilesPage(page, project, file.sourcePath);

    const dialog = await openDialog(
      page,
      page.getByRole("button", {
        name: uiText(projectFilesPageContentMessages.importTranslations),
        exact: true,
      }),
      uiText(importTranslationsDialogMessages.title),
    );
    // WebKit stretched it over the whole page.
    const { height } = (await dialog.boundingBox())!;
    expect(height).toBeGreaterThan(0);
    expect(height).toBeLessThan(page.viewportSize()!.height * 0.9);
  });
});
