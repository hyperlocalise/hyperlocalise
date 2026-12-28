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
 * Copies every translation of the open file as text, to paste into a chat, a spell checker or Word,
 * without downloading a file first.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { copyWholeTranslationMessages } from "@/components/content-editor/project-file/copy-whole-translation.messages";
import { db, schema } from "@/lib/database/client";
import { contentEditorQueueFilterCategoryMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { filterNameMessages } from "@/packages/content-editor/filtering-strings/filter-names.messages";
import { contentEditorOverflowMenuMessages } from "@/packages/content-editor/using-toolbar/more-menu.messages";

import { getE2ePage, loginAsAdmin, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import { exportXliff, openOverflowAction } from "../helpers/bilingual-files";
import { captureClipboard, readCapturedClipboard } from "../helpers/clipboard";
import {
  editorRow,
  filterQueue,
  openContentEditor,
  provisionEditorFixture,
  saveDraft,
  seedTranslations,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { openUploadedDocument, showView } from "../helpers/document-fixture";
import { selectionResult } from "../helpers/done-mark";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  createBranch,
  SOURCE_FILE_NAME,
  uploadSource,
  type Strings,
} from "../helpers/project-branches";
import { languageNameText, uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const TARGET_LOCALE = "fr-FR";
const MAIN = "main";
const BRANCH = "release-checkout";

/** Copies the whole translation and returns the text on the clipboard. */
async function copyWholeTranslation(page: Page) {
  await captureClipboard(page);
  await openOverflowAction(page, contentEditorOverflowMenuMessages.copyTranslation);
  return readCapturedClipboard(page);
}

/** The line under the toolbar that says how many translations were copied. */
async function copiedResult(page: Page, count: number) {
  const result = selectionResult(
    page,
    uiText(copyWholeTranslationMessages.copied, {
      count,
      language: languageNameText(TARGET_LOCALE),
    }),
  );
  await result.waitFor({ state: "visible" });
  return result;
}

describe("copy the whole translation", () => {
  useE2eBrowser();

  // @journey editor.copy-all
  it(
    "copies every saved translation in the order of the file, whatever the list shows",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginWithRole(page, "localization_manager");
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "title", sourceText: "Your basket", text: "Votre panier", status: "approved" },
        { key: "lines", sourceText: "One\nTwo", text: "Un\nDeux", status: "needs_review" },
        { key: "later", sourceText: "See you later", text: "À plus tard", status: "draft" },
        { key: "old", sourceText: "Old text", text: "Ancien texte", status: "approved" },
        { key: "soon", sourceText: "Coming soon" },
        { key: "thanks", sourceText: "Thank you", text: "Merci", status: "approved" },
      ]);
      await db
        .update(schema.projectTranslationKeys)
        .set({ isHidden: true })
        .where(eq(schema.projectTranslationKeys.id, file.keyIds.old!));
      await openContentEditor(page, project, file.sourcePath);
      await filterQueue(
        page,
        contentEditorQueueFilterCategoryMessages.status,
        uiText(filterNameMessages.filterNeedsReview),
      );
      await editorRow(page, "Thank you").waitFor({ state: "detached" });

      expect(await copyWholeTranslation(page)).toBe("Votre panier\nUn\nDeux\nÀ plus tard\nMerci");
      expect(await (await copiedResult(page, 4)).innerText()).toContain(
        uiText(copyWholeTranslationMessages.untranslated, { count: 1 }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.copy-all
  it(
    "leaves out an edit that isn't saved yet, and says so",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginWithRole(page, "localization_manager");
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "title", sourceText: "Your basket", text: "Votre panier", status: "draft" },
        { key: "thanks", sourceText: "Thank you", text: "Merci", status: "draft" },
      ]);
      await openContentEditor(page, project, file.sourcePath);
      await typeTranslation(page, editorRow(page, "Your basket"), "Mon panier");

      expect(await copyWholeTranslation(page)).toBe("Votre panier\nMerci");
      await selectionResult(
        page,
        uiPattern(copyWholeTranslationMessages.unsaved, { count: 1 }),
      ).waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.copy-all.document
  it(
    "writes links and code of a Markdown file as the file does",
    async () => {
      const french = [
        ["Set up", "Installer"],
        ["See the", "Voir le"],
        ["and run", "et lancer"],
        ["first.", "d'abord."],
      ] as const;
      const { page } = await openUploadedDocument({
        extension: ".md",
        content:
          "# Set up\n\nSee the [guide](https://example.com/en) and run `npm install` first.\n",
        targetLocales: [TARGET_LOCALE],
        beforeOpen: async (_page, { project, segments }) => {
          await seedTranslations(
            project,
            TARGET_LOCALE,
            Object.fromEntries(
              segments.map(({ key, sourceText }) => [
                key,
                {
                  // Only the words change, so the placeholders stay as the import wrote them.
                  text: french.reduce((text, [from, to]) => text.replace(from, to), sourceText),
                  status: "approved",
                },
              ]),
            ),
          );
        },
      });
      await showView(page, "strings");

      expect(await copyWholeTranslation(page)).toBe(
        "Installer\nVoir le [guide](https://example.com/en) et lancer `npm install` d'abord.",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.copy-all.branch
  it(
    "copies and downloads the strings of the open branch",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Copy translation E2E");
      const strings: Strings = {
        title: { sourceText: "Your basket", text: null, status: null },
        pay: { sourceText: "Pay now", text: null, status: null },
      };
      await uploadSource(page, project, MAIN, strings);
      await seedTranslations(project, TARGET_LOCALE, {
        title: { text: "Votre panier", status: "approved" },
        pay: { text: "Payer", status: "approved" },
      });
      await createBranch(page, project, BRANCH);
      await openContentEditor(page, project, SOURCE_FILE_NAME, BRANCH);
      await saveDraft(page, editorRow(page, "Pay now"), "Payer maintenant");

      expect(await copyWholeTranslation(page)).toBe("Votre panier\nPayer maintenant");
      expect(await exportXliff(page)).toContain("Payer maintenant");
    },
    TEST_TIMEOUT_MS,
  );
});
