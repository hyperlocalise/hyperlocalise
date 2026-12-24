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
 * Guidelines in the file types the upload page takes. The guideline worker reads the text of each
 * file, and says why when it cannot: `apps/guideline-ingest-lambda` and `internal/textextract`.
 *
 * Every file is chosen on the upload page. The stack has no model that reads pictures, so a PDF
 * without text stays unreadable.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { guidelineDocumentDetailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-document-detail-content.messages";
import { guidelineDocumentsSectionMessages as listMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-documents-section.messages";
import { guidelineUploadMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/upload/_components/guideline-upload.messages";
import { fileDropAreaMessages } from "@/components/ui/file-drop-area.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { dismissUpdateAnnouncer, getE2ePage, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  guidelineRow,
  type GuidelineWorld,
  INDEXED,
  indexedRows,
  openKnowledge,
  provisionGuidelineWorld,
  seedAssignment,
  translationUses,
  waitUntilIndexed,
} from "../helpers/guideline-fixture";
import { damagedPdfFile, pdfFile } from "../helpers/pdf-file";
import { readPlaywrightDownload } from "../helpers/project-files";
import { uiText } from "../helpers/ui-text";
import { damagedWordFile, lockedWordFile, wordFile } from "../helpers/word-file";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
/** How much of a guideline's text is kept: `DefaultMaxRunes` in internal/textextract. */
const MAX_CHARACTERS = 50_000;

const PDF = "application/pdf";
const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MARKDOWN = "text/markdown";

type GuidelineFile = { name: string; mimeType: string; buffer: Buffer };

/** Opens the upload page. Returns its file input and its upload button. */
async function openUpload(page: Page, world: GuidelineWorld) {
  await openPage(page, organizationPath(world.slug, "/knowledge/upload"), "page-guideline-upload");
  await dismissUpdateAnnouncer(page, 1_000);
  const upload = page.getByTestId("page-guideline-upload");
  return {
    input: upload.locator('input[type="file"]'),
    submit: upload.getByRole("button", { name: uiText(guidelineUploadMessages.uploadFile) }),
  };
}

/** Chooses a file on the upload page and presses the upload button. */
async function submitFile(page: Page, world: GuidelineWorld, file: GuidelineFile) {
  const { input, submit } = await openUpload(page, world);
  // The page renders before it hydrates, and a file chosen before that is ignored.
  await vi.waitFor(
    async () => {
      if (!(await submit.isEnabled())) {
        await input.setInputFiles(file);
      }
      expect(await submit.isEnabled()).toBe(true);
    },
    { timeout: UI_TIMEOUT_MS, interval: 500 },
  );
  await submit.click();
}

/** Uploads a file, and waits until its row in the list says how reading it ended. */
async function uploadAndRead(
  page: Page,
  world: GuidelineWorld,
  file: GuidelineFile,
  end: "ready" | "failed",
) {
  await submitFile(page, world, file);
  await page.getByTestId("page-guidelines").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const row = guidelineRow(page, file.name);
  await row
    .getByText(uiText(listMessages[end]), { exact: true })
    .waitFor({ state: "visible", timeout: INDEXED.timeout });
  return row;
}

/** What is stored for the workspace's guidelines. */
function readGuidelines(world: GuidelineWorld) {
  const documents = schema.guidelineDocuments;
  return db
    .select({
      id: documents.id,
      filename: documents.filename,
      contentType: documents.contentType,
      status: documents.status,
      errorCode: documents.errorCode,
      content: documents.content,
      truncated: documents.truncated,
    })
    .from(documents)
    .where(eq(documents.organizationId, world.organizationId));
}

/** What is stored for the guideline of this file. */
async function readGuideline(world: GuidelineWorld, { name }: GuidelineFile) {
  const guideline = (await readGuidelines(world)).find(({ filename }) => filename === name);
  expect(guideline, `${name} is not stored`).toBeDefined();
  return guideline!;
}

/** Downloads a guideline from its own page. */
async function downloadGuideline(page: Page, world: GuidelineWorld, documentId: string) {
  await openPage(
    page,
    organizationPath(world.slug, `/knowledge/${documentId}`),
    "page-guideline-document",
  );
  await dismissUpdateAnnouncer(page, 1_000);
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: UI_TIMEOUT_MS }),
    page
      .getByTestId("page-guideline-document")
      .getByRole("button", { name: uiText(guidelineDocumentDetailMessages.download), exact: true })
      .click(),
  ]);
  return { name: download.suggestedFilename(), buffer: await readPlaywrightDownload(download) };
}

describe("Guideline files", () => {
  useE2eBrowser();

  // @journey guide.upload.format
  it.each([
    {
      name: "checkout-style.pdf",
      mimeType: PDF,
      build: (text: string) => pdfFile({ text }),
    },
    {
      name: "checkout-style.docx",
      mimeType: WORD,
      build: async (text: string) => Buffer.from(await wordFile([{ text, label: "Always" }])),
    },
    {
      name: "checkout-style.md",
      mimeType: MARKDOWN,
      build: (text: string) => Buffer.from(`${text}\n`),
    },
  ])(
    "reads $name, uses it in its project and gives the same file back",
    async ({ name, mimeType, build }) => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const file = { name, mimeType, buffer: await build(world.content) };

      await uploadAndRead(page, world, file, "ready");
      const guideline = await readGuideline(world, file);
      expect(guideline).toMatchObject({
        status: "ready",
        errorCode: null,
        contentType: mimeType,
        content: world.content,
        truncated: false,
      });
      await waitUntilIndexed(guideline.id, world.content);

      const downloaded = await downloadGuideline(page, world, guideline.id);
      expect(downloaded.name).toBe(name);
      expect(downloaded.buffer.equals(file.buffer)).toBe(true);

      const auth = await openKnowledge(page, world);
      await seedAssignment(auth, world, guideline.id, world.projectA);
      expect(await translationUses(world, world.projectA, guideline.id)).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.upload.refused
  it(
    "says why a PDF or a Word file could not be read",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const unreadable = [
        {
          name: "locked.pdf",
          mimeType: PDF,
          buffer: pdfFile({ text: world.content, isLocked: true }),
          errorCode: "encrypted",
          reason: listMessages.errorEncrypted,
        },
        {
          name: "damaged.pdf",
          mimeType: PDF,
          buffer: damagedPdfFile(),
          errorCode: "malformed",
          reason: listMessages.errorMalformed,
        },
        {
          name: "scanned.pdf",
          mimeType: PDF,
          buffer: pdfFile({}),
          errorCode: "no_text",
          reason: listMessages.errorNoText,
        },
        {
          name: "locked.docx",
          mimeType: WORD,
          buffer: lockedWordFile(),
          errorCode: "encrypted",
          reason: listMessages.errorEncrypted,
        },
        {
          name: "damaged.docx",
          mimeType: WORD,
          buffer: await damagedWordFile(),
          errorCode: "malformed",
          reason: listMessages.errorMalformed,
        },
      ];

      for (const { errorCode, reason, ...file } of unreadable) {
        const row = await uploadAndRead(page, world, file, "failed");
        await row
          .getByText(uiText(reason), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        const guideline = await readGuideline(world, file);
        expect(guideline).toMatchObject({ status: "failed", errorCode, content: "" });
        expect(await indexedRows(guideline.id)).toEqual([]);
      }
      expect(await readGuidelines(world)).toHaveLength(unreadable.length);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.upload.refused
  it(
    "refuses a file type it does not take, by its name or by its content",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);

      // The page itself refuses a name it does not know.
      const { input, submit } = await openUpload(page, world);
      const spreadsheet = {
        name: "style.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(world.content),
      };
      const refusal = page
        .getByTestId("page-guideline-upload")
        .getByRole("alert")
        .filter({
          hasText: uiText(fileDropAreaMessages.unsupportedType, { name: spreadsheet.name }),
        });
      // As above: a file chosen before the page hydrates is ignored.
      await vi.waitFor(
        async () => {
          if (!(await refusal.isVisible())) {
            await input.setInputFiles(spreadsheet);
          }
          expect(await refusal.isVisible()).toBe(true);
        },
        { timeout: UI_TIMEOUT_MS, interval: 1_000 },
      );
      expect(await submit.isDisabled()).toBe(true);

      // The name of this one is fine, so the server has to look inside.
      const renamed = {
        name: "renamed.pdf",
        mimeType: PDF,
        buffer: Buffer.from([0x00, 0x01, 0x02, 0x03, 0xff, 0xfe, 0xfd, 0xfc]),
      };
      const [response] = await Promise.all([
        page.waitForResponse(
          (candidate) =>
            candidate.request().method() === "POST" &&
            new URL(candidate.url()).pathname.endsWith("/guidelines/documents"),
          // Opening the upload page counts too.
          { timeout: INDEXED.timeout },
        ),
        submitFile(page, world, renamed),
      ]);
      expect(response.status()).toBe(415);
      expect(await response.json()).toMatchObject({ error: "unsupported_guideline_format" });
      await page
        .locator('[data-sonner-toast][data-type="error"]')
        .filter({ hasText: uiText(listMessages.uploadFailed, { filename: renamed.name }) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      expect(await readGuidelines(world)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.upload.long
  it(
    "uses only the beginning of a very long guideline, and says so",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      // One rule a paragraph, so the cut falls inside a paragraph and the last rule is lost.
      const rule = "Write short sentences and name the button that the reader has to press.";
      const rules = Array.from({ length: 800 }, (_, index) => `Rule ${index + 1}. ${rule}`);
      const lastRule = "Never write the last rule.";
      const text = [world.content, ...rules, lastRule].join("\n\n");
      expect(text.length).toBeGreaterThan(MAX_CHARACTERS);
      const file = { name: "long-style.md", mimeType: MARKDOWN, buffer: Buffer.from(text) };

      const row = await uploadAndRead(page, world, file, "ready");
      await row
        .getByText(uiText(listMessages.truncated))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const guideline = await readGuideline(world, file);
      const kept = text.slice(0, MAX_CHARACTERS).trim();
      expect(guideline).toMatchObject({ status: "ready", errorCode: null, truncated: true });
      expect(guideline.content).toBe(kept);
      const indexed = (await indexedRows(guideline.id)).map((indexedRow) => indexedRow.text);
      expect(indexed.toSorted()).toEqual(kept.split("\n\n").toSorted());

      // The file itself is kept whole.
      const downloaded = await downloadGuideline(page, world, guideline.id);
      expect(downloaded.buffer.equals(file.buffer)).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );
});
