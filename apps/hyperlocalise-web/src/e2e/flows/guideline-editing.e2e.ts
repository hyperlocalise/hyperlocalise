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
 * A guideline that a person writes, edits or replaces in the app. Each save makes a new version. The
 * worker indexes its text in docker/turbopuffer-mock-e2e in place of the old text, and a translation
 * records in `jobs.generation_provenance` which version it used.
 */
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { guidelineViewMessages } from "@/packages/guidelines/editing-guidelines/guideline-view.messages";
import { guidelineListMessages } from "@/packages/guidelines/browsing-guidelines/guideline-list.messages";
import { guidelineTextDialogMessages } from "@/packages/guidelines/editing-guidelines/guideline-text-dialog.messages";
import { guidelineUploadSectionMessages } from "@/packages/guidelines/adding-guidelines/guideline-upload-section.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  openDialog,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import { failNextGoSvcRequest, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  assignedProjectIds,
  findGuideline,
  guidelineRow,
  guidelineUse,
  type GuidelineWorld,
  INDEXED,
  indexedRows,
  openKnowledge,
  provisionGuidelineWorld,
  seedAssignment,
  seedGuideline,
} from "../helpers/guideline-fixture";
import { uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const dialogMessages = guidelineTextDialogMessages;
const TEST_TIMEOUT_MS = 300_000;
const VISIBLE = { state: "visible", timeout: 30_000 } as const;
const HIDDEN = { state: "hidden", timeout: 30_000 } as const;

const documents = schema.guidelineDocuments;

async function readGuideline(documentId: string) {
  const [document] = await db
    .select({
      title: documents.title,
      filename: documents.filename,
      content: documents.content,
      version: documents.version,
      status: documents.status,
      revisionId: documents.revisionId,
      indexedRevisionId: documents.indexedRevisionId,
    })
    .from(documents)
    .where(eq(documents.id, documentId));
  return document!;
}

/** Waits until this version is ready and the index holds its text, and nothing of another version. */
async function waitForVersion(documentId: string, version: number, content: string) {
  await vi.waitFor(async () => {
    const document = await readGuideline(documentId);
    expect(document).toMatchObject({ version, status: "ready", content });
    expect(document.indexedRevisionId).toBe(document.revisionId);
    const rows = await indexedRows(documentId);
    expect(rows.map((row) => [row.revision_id, row.text])).toEqual([
      [document.revisionId, content],
    ]);
  }, INDEXED);
}

/** Checks that the next translation in project A uses this version of the guideline. */
async function expectVersionInUse(world: GuidelineWorld, documentId: string, version: number) {
  const { revisionId } = await readGuideline(documentId);
  expect(await guidelineUse(world, world.projectA, documentId)).toMatchObject({
    version,
    revisionId,
  });
}

/** A guideline that project A uses, opened on its own page. */
async function openAssignedGuideline(write?: (word: string) => string) {
  const page = getE2ePage();
  const provisioned = await provisionGuidelineWorld(page);
  const world = { ...provisioned, content: write?.(provisioned.word) ?? provisioned.content };
  const auth = await openKnowledge(page, world);
  const documentId = await seedGuideline(auth, world);
  await seedAssignment(auth, world, documentId, world.projectA);
  await waitForVersion(documentId, 1, world.content);

  await openPage(
    page,
    organizationPath(world.slug, `/knowledge/${documentId}`),
    "page-guideline-document",
  );
  await dismissUpdateAnnouncer(page, 1_000);
  return { page, world, auth, documentId, detail: page.getByTestId("page-guideline-document") };
}

function titleBox(dialog: Locator) {
  return dialog.getByRole("textbox", { name: uiText(dialogMessages.titleLabel), exact: true });
}

function textBox(dialog: Locator) {
  return dialog.locator(".ProseMirror");
}

function dialogButton(dialog: Locator, message: "save" | "cancel") {
  return dialog.getByRole("button", {
    name: uiText(message === "save" ? dialogMessages.save : formDialogMessages.cancel),
    exact: true,
  });
}

/** Opens the guideline for editing, and checks that it shows the saved title and text. */
async function openEditor(page: Page, detail: Locator, saved: { title: string; content: string }) {
  const dialog = await openDialog(
    page,
    detail.getByRole("button", { name: uiText(guidelineViewMessages.edit), exact: true }),
    uiText(dialogMessages.editTitle),
  );
  await textBox(dialog).getByText(saved.content, { exact: true }).waitFor(VISIBLE);
  expect(await titleBox(dialog).inputValue()).toBe(saved.title);
  return dialog;
}

async function typeText(page: Page, dialog: Locator, text: string) {
  await textBox(dialog).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.type(text);
}

async function save(dialog: Locator) {
  await dialogButton(dialog, "save").click();
  await dialog.waitFor(HIDDEN);
}

/** Saves without a title and a text, and waits for both to be refused. */
async function expectEmptyRefused(page: Page, dialog: Locator) {
  await titleBox(dialog).fill("  ");
  await typeText(page, dialog, "");
  await dialogButton(dialog, "save").click();
  await dialog.getByText(uiText(dialogMessages.titleRequired), { exact: true }).waitFor(VISIBLE);
  await dialog.getByText(uiText(dialogMessages.contentRequired), { exact: true }).waitFor(VISIBLE);
}

/** Checks that the page shows a ready guideline with this text, without a reload. */
async function expectShownReady(detail: Locator, content: string) {
  await detail.getByText(content, { exact: true }).waitFor(VISIBLE);
  await detail.getByText(uiText(guidelineViewMessages.ready), { exact: true }).waitFor(VISIBLE);
}

describe("Guideline editing", () => {
  useE2eBrowser();

  // @journey guide.write > guide.follow
  it(
    "writes a guideline in the app, which a project then uses",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      await openPage(
        page,
        organizationPath(world.slug, "/knowledge/upload"),
        "page-guideline-upload",
      );
      const dialog = await openDialog(
        page,
        page.getByTestId("page-guideline-upload").getByRole("button", {
          name: uiText(guidelineUploadSectionMessages.markdownText),
          exact: true,
        }),
        uiText(dialogMessages.createTitle),
      );

      await expectEmptyRefused(page, dialog);
      expect(await db.$count(documents, eq(documents.organizationId, world.organizationId))).toBe(
        0,
      );

      await titleBox(dialog).fill(world.title);
      await typeText(page, dialog, world.content);
      await save(dialog);

      await page.getByTestId("page-guidelines").waitFor(VISIBLE);
      await guidelineRow(page, world.title)
        .getByText(uiText(guidelineListMessages.ready), { exact: true })
        .waitFor({ state: "visible", timeout: INDEXED.timeout });
      const { id: documentId } = (await findGuideline(world))!;
      await waitForVersion(documentId, 1, world.content);

      await seedAssignment(auth, world, documentId, world.projectA);
      await expectVersionInUse(world, documentId, 1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.edit
  it(
    "uses only the new text after each edit, and opens the next edit with it",
    async () => {
      const { page, world, documentId, detail } = await openAssignedGuideline();
      await expectVersionInUse(world, documentId, 1);

      const texts = [
        world.content,
        `Never write ${world.word} in capitals on checkout buttons.`,
        `Put ${world.word} first on checkout buttons.`,
      ];
      for (const [index, text] of texts.slice(1).entries()) {
        const dialog = await openEditor(page, detail, {
          title: world.title,
          content: texts[index]!,
        });
        await typeText(page, dialog, text);
        await save(dialog);

        await waitForVersion(documentId, index + 2, text);
        await expectShownReady(detail, text);
        expect(await detail.getByText(texts[index]!, { exact: true }).count()).toBe(0);
        await expectVersionInUse(world, documentId, index + 2);
      }
      expect(await assignedProjectIds(documentId)).toEqual([world.projectA.projectId]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.edit
  it(
    "uses only the text of a new file, and stays assigned to its project",
    async () => {
      const { page, world, documentId, detail } = await openAssignedGuideline();
      const content = `Never write ${world.word} in capitals on checkout buttons.`;
      const filename = "replacement.md";

      const dialog = await openEditor(page, detail, world);
      await dialog.locator('input[type="file"]').setInputFiles({
        name: filename,
        mimeType: "text/markdown",
        buffer: Buffer.from(content),
      });
      await dialog.getByText(filename, { exact: true }).waitFor(VISIBLE);
      await save(dialog);

      await waitForVersion(documentId, 2, content);
      await expectShownReady(detail, content);
      expect(await readGuideline(documentId)).toMatchObject({ title: world.title, filename });
      expect(await assignedProjectIds(documentId)).toEqual([world.projectA.projectId]);
      await expectVersionInUse(world, documentId, 2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.edit
  it(
    "changes only the title, and keeps the text, the file and the project",
    async () => {
      // The editor writes an underscore with a backslash, so a text it saved again would differ.
      const { page, world, documentId, detail } = await openAssignedGuideline(
        (word) => `Keep the key pay_now_button for ${word} at checkout.`,
      );
      const { filename } = await readGuideline(documentId);
      const title = `Renamed ${world.word}`;

      const dialog = await openEditor(page, detail, world);
      await titleBox(dialog).fill(title);
      await save(dialog);

      await detail.getByRole("heading", { name: title, exact: true }).waitFor(VISIBLE);
      await waitForVersion(documentId, 2, world.content);
      expect(await readGuideline(documentId)).toMatchObject({ title, filename });
      expect(await assignedProjectIds(documentId)).toEqual([world.projectA.projectId]);
      await expectVersionInUse(world, documentId, 2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.edit.failed
  it(
    "changes nothing when an edit is cancelled or has no title and text",
    async () => {
      const { page, world, documentId, detail } = await openAssignedGuideline();
      const before = await readGuideline(documentId);

      const cancelled = await openEditor(page, detail, world);
      await titleBox(cancelled).fill("Cancelled title");
      await typeText(page, cancelled, "Cancelled text");
      await dialogButton(cancelled, "cancel").click();
      await page
        .getByRole("button", { name: uiText(formDialogMessages.discard), exact: true })
        .click();
      await cancelled.waitFor(HIDDEN);

      const empty = await openEditor(page, detail, world);
      await expectEmptyRefused(page, empty);
      await dialogButton(empty, "cancel").click();
      await page
        .getByRole("button", { name: uiText(formDialogMessages.discard), exact: true })
        .click();
      await empty.waitFor(HIDDEN);

      expect(await readGuideline(documentId)).toEqual(before);
      await waitForVersion(documentId, 1, world.content);
      await expectShownReady(detail, world.content);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.edit.failed
  it(
    "keeps the old text in use when a save fails, and saves the edit on a retry",
    async () => {
      const { page, world, auth, documentId, detail } = await openAssignedGuideline();
      const before = await readGuideline(documentId);
      const content = `Never write ${world.word} in capitals on checkout buttons.`;
      const failure = "Guideline storage is down";
      const url = goSvcOrgUrl(auth, world.slug, "guidelines", "documents", documentId);
      const failSave = await failNextGoSvcRequest(page, "PUT", new URL(url).pathname, failure);
      try {
        const dialog = await openEditor(page, detail, world);
        await typeText(page, dialog, content);
        await dialogButton(dialog, "save").click();
        await expectFailure(page, uiText(dialogMessages.saveFailed));
        await expectFailure(page, failure);
        expect(failSave.wasFailed()).toBe(true);

        expect(await readGuideline(documentId)).toEqual(before);
        await waitForVersion(documentId, 1, world.content);
        await expectVersionInUse(world, documentId, 1);

        // The edit is still in the dialog.
        await textBox(dialog).getByText(content, { exact: true }).waitFor(VISIBLE);
        await save(dialog);
      } finally {
        await failSave.stop();
      }

      await waitForVersion(documentId, 2, content);
      await expectShownReady(detail, content);
      await expectVersionInUse(world, documentId, 2);
    },
    TEST_TIMEOUT_MS,
  );
});
