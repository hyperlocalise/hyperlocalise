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
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSegmentEditsMessages } from "@/packages/content-editor/changing-strings/split-and-join.messages";
import { contentEditorSegmentActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { translationActionsMessages } from "../../packages/content-editor/writing-translations/translation-actions.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { db, schema } from "@/lib/database/client";
import { segmentJoinText } from "@/lib/projects/files/segment-edits";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
} from "../helpers/content-editor-fixture";
import {
  htmlDocument,
  markdownDocument,
  openUploadedDocument as openDocument,
  showView,
  waitForSegments,
} from "../helpers/document-fixture";
import { downloadApprovedTranslations, openFilesPage } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** Time for a change to reach the database after the click. */
const SAVED = { timeout: 15_000, interval: 250 };
const EDITOR_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 240_000;
const TARGET_LOCALE = "fr-FR";

const FOX = "The quick brown fox";
const DOG = "jumps over the lazy dog.";
const FIRST_SENTENCE = "First sentence.";
const SECOND_SENTENCE = "Second sentence.";
const SENTENCES = `${FIRST_SENTENCE} ${SECOND_SENTENCE}`;
/** A sentence broken over two paragraphs, to join, and a paragraph of two sentences, to split. */
const PARAGRAPHS = [FOX, DOG, SENTENCES];
/** The last paragraph split before "Second": the space stays with the first part. */
const SPLIT_SENTENCES = [`${FIRST_SENTENCE} `, SECOND_SENTENCE];

/** Uploads a document of these paragraphs and opens its rows in the grid. */
async function openUploadedDocument(extension: ".md" | ".html", content: string) {
  const opened = await openDocument({
    extension,
    content,
    segments: PARAGRAPHS,
    namePrefix: "Split and join E2E",
  });
  // A document opens on its preview. The rows are in the tab beside it.
  await showView(opened.page, "grid");
  return opened;
}

/** Opens the dialog that asks where to split a row. */
async function openSplitDialog(page: Page, row: Locator) {
  await openRow(row);
  await chooseStringAction(page, row, contentEditorSegmentEditsMessages.splitAction);
  const dialog = page.getByRole("dialog", {
    name: uiText(contentEditorSegmentEditsMessages.splitTitle),
  });
  await dialog.waitFor({ state: "visible" });
  return dialog;
}

/** Splits at the place whose second part starts with this text. */
async function splitBefore(dialog: Locator, text: string) {
  await dialog.getByRole("option", { name: text }).click();
  await dialog
    .getByRole("button", {
      name: uiText(contentEditorSegmentEditsMessages.splitConfirm),
      exact: true,
    })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: EDITOR_TIMEOUT_MS });
}

async function joinWithNext(page: Page, row: Locator) {
  await openRow(row);
  await chooseStringAction(page, row, contentEditorSegmentEditsMessages.joinAction);
}

/** The row of the first two paragraphs, joined. */
function joinedRow(page: Page) {
  return editorRow(page, FOX).filter({ hasText: DOG });
}

describe("splitting and joining segments", () => {
  useE2eBrowser();

  // @journey editor.split
  it(
    "splits a segment before a word, opens the first part, and joins the parts back",
    async () => {
      const { page, projectId } = await openUploadedDocument(".md", markdownDocument(PARAGRAPHS));

      await splitBefore(await openSplitDialog(page, editorRow(page, SENTENCES)), "Second");
      await waitForSegments(projectId, [FOX, DOG, ...SPLIT_SENTENCES]);

      const firstPart = editorRow(page, FIRST_SENTENCE).filter({ hasNotText: SECOND_SENTENCE });
      await firstPart
        .and(page.locator("[data-focused]"))
        .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });

      await joinWithNext(page, firstPart);
      await waitForSegments(projectId, PARAGRAPHS);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.split
  it(
    "joins two paragraphs, and splits them again only where they meet",
    async () => {
      const { page, projectId } = await openUploadedDocument(".md", markdownDocument(PARAGRAPHS));

      await joinWithNext(page, editorRow(page, FOX));
      await waitForSegments(projectId, [segmentJoinText([FOX, DOG]), SENTENCES]);

      const dialog = await openSplitDialog(page, joinedRow(page));
      expect(await dialog.getByRole("option").count()).toBe(1);
      await splitBefore(dialog, DOG);
      await waitForSegments(projectId, PARAGRAPHS);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.split
  it(
    "keeps the join point in a translation, and preserves it when joined again",
    async () => {
      const { page, projectId } = await openUploadedDocument(".md", markdownDocument(PARAGRAPHS));
      await joinWithNext(page, editorRow(page, FOX));
      await waitForSegments(projectId, [segmentJoinText([FOX, DOG]), SENTENCES]);

      // The translation has a line for each paragraph, and Enter goes to the next one.
      const row = joinedRow(page);
      await openRow(row);
      await row
        .getByRole("textbox", {
          name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
        })
        .getByRole("paragraph")
        .first()
        .click();
      await page.keyboard.type("Le vif renard brun");
      await page.keyboard.press("Enter");
      await page.keyboard.type("saute par-dessus le chien.");
      await chooseStringAction(page, row, translationActionsMessages.draftAction);
      const saved = [
        {
          text: segmentJoinText(["Le vif renard brun", "saute par-dessus le chien."]),
          status: "draft",
        },
      ];
      await vi.waitFor(async () => {
        expect(Object.values(await readTranslations(projectId))).toEqual(saved);
      }, SAVED);

      await joinWithNext(page, row);
      await waitForSegments(projectId, [segmentJoinText(PARAGRAPHS)]);
      await vi.waitFor(async () => {
        expect(Object.values(await readTranslations(projectId))).toEqual([
          {
            text: segmentJoinText(["Le vif renard brun", "saute par-dessus le chien.", ""]),
            status: "draft",
          },
        ]);
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.split.upload
  it(
    "keeps a split when the file is uploaded again, until its paragraph changes",
    async () => {
      const { page, projectId, upload } = await openUploadedDocument(
        ".md",
        markdownDocument(PARAGRAPHS),
      );
      await splitBefore(await openSplitDialog(page, editorRow(page, SENTENCES)), "Second");
      await waitForSegments(projectId, [FOX, DOG, ...SPLIT_SENTENCES]);

      // The new paragraph shows that the upload was imported.
      const added = "A new last paragraph.";
      await upload(markdownDocument([...PARAGRAPHS, added]));
      await waitForSegments(projectId, [FOX, DOG, ...SPLIT_SENTENCES, added], BACKGROUND_WORK);

      const changed = `${FIRST_SENTENCE} Another sentence.`;
      await upload(markdownDocument([FOX, DOG, changed, added]));
      await waitForSegments(projectId, [FOX, DOG, changed, added], BACKGROUND_WORK);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.split.file
  it.each([
    { extension: ".md", source: markdownDocument, translated: markdownDocument },
    {
      extension: ".html",
      source: htmlDocument,
      translated: (paragraphs: string[]) => htmlDocument(paragraphs, TARGET_LOCALE),
    },
  ] as const)(
    "writes split and joined translations back into their paragraphs of a $extension file",
    async ({ extension, source, translated }) => {
      const { page, project, projectId, sourcePath } = await openUploadedDocument(
        extension,
        source(PARAGRAPHS),
      );
      await joinWithNext(page, editorRow(page, FOX));
      await waitForSegments(projectId, [segmentJoinText([FOX, DOG]), SENTENCES]);
      // The editor opens the joined row. Opening another row before that would be undone.
      await joinedRow(page)
        .and(page.locator("[data-focused]"))
        .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      await splitBefore(await openSplitDialog(page, editorRow(page, SENTENCES)), "Second");
      const segments = await waitForSegments(projectId, [
        segmentJoinText([FOX, DOG]),
        ...SPLIT_SENTENCES,
      ]);

      const texts = [
        segmentJoinText(["Le vif renard brun", "saute par-dessus le chien."]),
        "Première phrase. ",
        "Deuxième phrase.",
      ];
      await db.insert(schema.projectTranslations).values(
        segments.map(({ id }, index) => ({
          organizationId: project.organizationId,
          projectId,
          translationKeyId: id,
          targetLocale: TARGET_LOCALE,
          text: texts[index]!,
          status: "approved" as const,
        })),
      );

      await openFilesPage(page, project, sourcePath);
      const download = await downloadApprovedTranslations(page, sourcePath, TARGET_LOCALE);
      expect(download.content.toString("utf8")).toBe(
        translated([
          "Le vif renard brun",
          "saute par-dessus le chien.",
          "Première phrase. Deuxième phrase.",
        ]),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.split.refused
  it(
    "does not offer to split or join the strings of a resource file",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "home.intro", sourceText: SENTENCES, text: "Bonjour" },
        { key: "home.outro", sourceText: FOX, text: "Au revoir" },
      ]);
      await openContentEditor(page, project, file.sourcePath);

      const row = editorRow(page, SENTENCES);
      await openRow(row);
      await row
        .getByRole("button", { name: uiText(contentEditorSegmentActionsMessages.triggerAria) })
        .click();
      const action = (name: string) => page.getByRole("menuitem", { name });
      await action(uiText(contentEditorSegmentActionsMessages.activity)).waitFor({
        state: "visible",
      });
      for (const message of [
        contentEditorSegmentEditsMessages.splitAction,
        contentEditorSegmentEditsMessages.joinAction,
      ]) {
        expect(await action(uiText(message)).count()).toBe(0);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
