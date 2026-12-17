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
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSegmentEditsMessages } from "@/components/content-editor/segment/content-editor-segment-edits.messages";
import { contentEditorSegmentActionsMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import {
  contentEditorEditorPanelMessages,
  contentEditorTargetEditorMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorViewTitleMessages } from "@/components/content-editor/workspace/views/content-editor-view-registry.messages";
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
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { downloadApprovedTranslations, openFilesPage } from "../helpers/project-files";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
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

const markdownDocument = (paragraphs: string[]) => `${paragraphs.join("\n\n")}\n`;
const htmlDocument = (paragraphs: string[], language = "en-US") =>
  [
    "<!doctype html>",
    `<html lang="${language}">`,
    "<body>",
    ...paragraphs.map((paragraph) => `<p>${paragraph}</p>`),
    "</body>",
    "</html>",
    "",
  ].join("\n");

/** The file's visible segments, in reading order. */
function readSegments(projectId: string) {
  return db
    .select({
      id: schema.projectTranslationKeys.id,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.isHidden, false),
      ),
    )
    .orderBy(asc(schema.projectTranslationKeys.position));
}

async function waitForSegments(projectId: string, sourceTexts: string[], options = SAVED) {
  return vi.waitFor(async () => {
    const segments = await readSegments(projectId);
    expect(segments.map(({ sourceText }) => sourceText)).toEqual(sourceTexts);
    return segments;
  }, options);
}

/** Signs in to a new project, uploads a document to it and opens the document's rows in the editor. */
async function openUploadedDocument(extension: ".md" | ".html", content: string) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Split and join E2E");
  const { secret } = await createApiKey(page, identity);
  const sourcePath = `guide-${randomUUID().slice(0, 8)}${extension}`;
  const upload = (newContent: string) =>
    uploadSourceFile(secret, project.projectId, sourcePath, newContent, sourcePath);

  await upload(content);
  await waitForSegments(project.projectId, PARAGRAPHS, BACKGROUND_WORK);
  await openContentEditor(page, project, sourcePath);
  // A document opens on its preview. The rows are in the tab beside it.
  await page
    .getByRole("tab", { name: uiText(contentEditorViewTitleMessages.grid), exact: true })
    .click({ timeout: EDITOR_TIMEOUT_MS });
  return { page, project, projectId: project.projectId, sourcePath, upload };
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

  it(
    "keeps the join point in a translation, and asks before another join deletes it",
    async () => {
      const { page, projectId } = await openUploadedDocument(".md", markdownDocument(PARAGRAPHS));
      await joinWithNext(page, editorRow(page, FOX));
      const joined = await waitForSegments(projectId, [segmentJoinText([FOX, DOG]), SENTENCES]);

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
      await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
      const saved = [
        {
          text: segmentJoinText(["Le vif renard brun", "saute par-dessus le chien."]),
          status: "draft",
        },
      ];
      await vi.waitFor(async () => {
        expect(Object.values(await readTranslations(projectId))).toEqual(saved);
      }, SAVED);

      const discard = page.getByRole("alertdialog", {
        name: uiText(contentEditorSegmentEditsMessages.discardTitle),
      });
      await joinWithNext(page, row);
      await discard
        .getByText(
          uiText(contentEditorSegmentEditsMessages.discardLocales, { locales: TARGET_LOCALE }),
        )
        .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      await discard
        .getByRole("button", {
          name: uiText(contentEditorSegmentEditsMessages.cancel),
          exact: true,
        })
        .click();
      await discard.waitFor({ state: "hidden" });
      expect(await readSegments(projectId)).toEqual(joined);
      expect(Object.values(await readTranslations(projectId))).toEqual(saved);

      await joinWithNext(page, row);
      await discard
        .getByRole("button", { name: uiText(contentEditorSegmentEditsMessages.discardConfirm) })
        .click();
      await waitForSegments(projectId, [segmentJoinText(PARAGRAPHS)]);
      expect(await readTranslations(projectId)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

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
