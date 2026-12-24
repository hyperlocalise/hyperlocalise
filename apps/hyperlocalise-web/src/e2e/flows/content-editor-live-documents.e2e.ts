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
 *
 * Two people have the same document open with the workspace-harmonia-reads flag on, in the views
 * that show a document as a whole (HL-1803). Each sees that the other is in it, in which paragraph
 * when the document has strings, and that the other is changing it.
 *
 * Each step leaves a picture in test-results/e2e/content-editor-live-documents/.
 */
import { eq } from "drizzle-orm";
import type { Locator, Page, Response } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { contentEditorConflictNoticeMessages as conflictMessages } from "@/components/content-editor/conflicts/content-editor-conflict-notice.messages";
import { contentEditorDocumentPaneMessages } from "@/components/content-editor/file-view/content-editor-document-pane.messages";
import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import { contentEditorPresenceMessages as presenceMessages } from "@/components/content-editor/presence/content-editor-presence.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";

import {
  getE2ePage,
  loginAsAdmin,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { openContentEditor, openSecondEditor } from "../helpers/content-editor-fixture";
import {
  htmlDocument,
  markdownDocument,
  waitForAnySegments,
  waitForSegments,
} from "../helpers/document-fixture";
import {
  provisionNativeProjectFixture,
  resolveIdentityOrganizationAndUser,
} from "../helpers/issue-sheet-fixture";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
const UI = { timeout: 30_000 };
/** A change of place or a first keystroke reaches the other editor in about a second. */
const LIVE = { timeout: 15_000 };
const PICTURES = "test-results/e2e/content-editor-live-documents";
const WIDE = { width: 1440, height: 900 };
const FRENCH = "fr-FR";
const TESS = "Tess Translator";

const WELCOME = "Welcome to the guide.";
const THANKS = "Thanks for reading.";
const PARAGRAPHS = [WELCOME, "Read the terms before you start.", THANKS];

const visible = (locator: Locator, options = LIVE) =>
  locator.first().waitFor({ state: "visible", ...options });
const translatedLabel = uiText(contentEditorFileViewMessages.targetHeading, { locale: FRENCH });
const htmlBody = (page: Page) =>
  page.frameLocator(`iframe[title="${translatedLabel}"]`).locator("body");
const documentPane = (page: Page) =>
  page.getByRole("region", { name: translatedLabel, exact: true });
/** AsciiDoc is edited as code. */
const codeBox = (page: Page) =>
  documentPane(page).getByRole("textbox", {
    name: uiText(contentEditorDocumentPaneMessages.codeAria),
  });
const editable = (page: Page) => documentPane(page).locator('[contenteditable="true"]').first();
/** The mark over a paragraph, with her name. */
const blockMark = (page: Page) =>
  page.locator('[data-slot="presence-blocks"] [data-slot="presence-marker"]').filter({
    hasText: TESS,
  });

/** Two members of one workspace, each with the same uploaded document open. */
async function openForTwo(input: {
  extension: string;
  content: string | Uint8Array<ArrayBuffer>;
  segments?: string[];
  /** Removes the strings its import wrote, as for a file from before Office files had any. */
  dropsStrings?: boolean;
}) {
  const page = getE2ePage();
  await page.context().clearCookies();
  await page.setViewportSize(WIDE);
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Live documents E2E", {
    targetLocales: [FRENCH],
  });
  const tessIdentity = await provisionWorkspaceMember(owner, "admin", {
    firstName: "Tess",
    lastName: "Translator",
  });
  const { user } = await resolveIdentityOrganizationAndUser(tessIdentity);
  for (const userId of [project.userId, user.id]) {
    await ensureDefaultWorkspaceTeamMembership({
      organizationId: project.organizationId,
      userId,
    });
  }
  const { secret } = await createApiKey(page, owner);
  await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
  const sourcePath = `guide${input.extension}`;
  await uploadSourceFile(secret, project.projectId, sourcePath, input.content, sourcePath);
  if (input.segments) await waitForSegments(project.projectId, input.segments, BACKGROUND_WORK);
  if (input.dropsStrings) {
    await waitForAnySegments(project.projectId);
    await db
      .delete(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, project.projectId));
  }

  await openContentEditor(page, project, sourcePath);
  const second = await openSecondEditor(page, tessIdentity, project, sourcePath);
  await second.page.setViewportSize(WIDE);
  return { page, tess: second.page, close: () => second.context.close() };
}

/** Types in the translated Word page or sheet. Univer draws them on a canvas, the largest one there. */
async function typeOnCanvas(page: Page) {
  const canvases = page.locator("canvas");
  const box = await vi.waitFor(async () => {
    const boxes = await Promise.all((await canvases.all()).map((canvas) => canvas.boundingBox()));
    const big = boxes.flatMap((item) =>
      item && item.width > 150 && item.height > 250 ? item : [],
    );
    // The translation is to the right of the source.
    const target = big.toSorted((left, right) => right.x - left.x)[0];
    if (!target || big.length < 2) throw new Error("The two files are not drawn yet");
    return target;
  }, UI);
  await page.mouse.click(box.x + box.width / 2, box.y + 120);
  await page.keyboard.type("Bonjour");
  await page.keyboard.press("Enter");
}

const picture = (page: Page, name: string) => page.screenshot({ path: `${PICTURES}/${name}.png` });

const isInDocument = (page: Page) =>
  visible(page.getByText(uiText(presenceMessages.onDocument, { names: TESS, count: 1 })), UI);
const isWarned = (
  page: Page,
  message: (typeof presenceMessages)["alsoEditingDocument" | "alsoEditingWholeFile"],
) =>
  visible(page.getByRole("status").filter({ hasText: uiText(message, { names: TESS, count: 1 }) }));

/** Waits until the mark is over the paragraph. */
async function marksParagraph(page: Page, paragraph: Locator) {
  await visible(blockMark(page));
  await vi.waitFor(async () => {
    const mark = await blockMark(page).first().boundingBox();
    const text = await paragraph.boundingBox();
    expect(Math.abs(mark!.y - text!.y)).toBeLessThan(4);
  }, LIVE);
}

/** Types in a document and saves it at once. */
async function typeAndSave(page: Page, place: Locator, text: string) {
  await place.click(UI);
  await page.keyboard.press("End");
  await page.keyboard.type(text);
  await page.keyboard.press("ControlOrMeta+s");
}

const staleNotice = (page: Page) => page.getByTestId("content-editor-stale-file-notice");
const isUpload = (response: Response) => response.url().includes("/cat/images/upload");
/** Runs `save` and waits until the server stored the file. */
async function storesFile(page: Page, save: () => Promise<void>) {
  const [response] = await Promise.all([page.waitForResponse(isUpload, UI), save()]);
  expect(response.status()).toBe(200);
}
const savesParagraph = (page: Page) =>
  visible(
    page.getByText(uiText(projectFileCatWorkspaceMessages.documentDraftsSaved, { count: 1 })),
    UI,
  );

describe("two people saving one document", () => {
  useE2eBrowser();

  // @journey document.together.clash
  it(
    "refuses the second save of a whole file, and lets the person choose",
    async () => {
      const { page, tess, close } = await openForTwo({
        extension: ".adoc",
        content: `= Guide\n\n${PARAGRAPHS.join("\n\n")}\n`,
      });
      try {
        await visible(codeBox(page), UI);
        await visible(codeBox(tess), UI);
        await storesFile(tess, () => typeAndSave(tess, codeBox(tess), " Bonjour"));

        await typeAndSave(page, codeBox(page), " Salut");
        await visible(staleNotice(page), UI);
        expect(await codeBox(page).inputValue()).toContain("Salut");
        await picture(page, "asciidoc-03-refused");

        await staleNotice(page)
          .getByRole("button", { name: uiText(conflictMessages.takeTheirs) })
          .click();
        await vi.waitFor(async () => {
          const text = await codeBox(page).inputValue();
          expect(text).toContain("Bonjour");
          expect(text).not.toContain("Salut");
        }, UI);

        await storesFile(page, () => typeAndSave(page, codeBox(page), " Merci"));
        await picture(page, "asciidoc-04-taken");
      } finally {
        await close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.together
  it(
    "keeps both edits of a markdown document when they are in different paragraphs",
    async () => {
      const { page, tess, close } = await openForTwo({
        extension: ".md",
        content: markdownDocument(PARAGRAPHS),
        segments: PARAGRAPHS,
      });
      try {
        await visible(editable(page).getByText(WELCOME), UI);
        await visible(editable(tess).getByText(THANKS), UI);
        await typeAndSave(tess, editable(tess).getByText(THANKS), " Bonjour");
        await savesParagraph(tess);
        await typeAndSave(page, editable(page).getByText(WELCOME), " Salut");
        await savesParagraph(page);

        await page.reload();
        await visible(editable(page).getByText("Bonjour"), UI);
        await visible(editable(page).getByText("Salut"), UI);
        expect(await staleNotice(page).count()).toBe(0);
        await picture(page, "markdown-04-both-saved");
      } finally {
        await close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});

describe("two people in one document, live", () => {
  useE2eBrowser();

  // @journey document.together
  it.each([
    { name: "markdown", extension: ".md", content: markdownDocument(PARAGRAPHS) },
    { name: "html", extension: ".html", content: htmlDocument(PARAGRAPHS) },
  ])(
    "shows who is in a $name document, in which paragraph, and that they change it",
    async ({ name, extension, content }) => {
      const { page, tess, close } = await openForTwo({ extension, content, segments: PARAGRAPHS });
      const textOf = (of: Page) => (extension === ".html" ? htmlBody(of) : documentPane(of));
      try {
        await isInDocument(page);
        await textOf(tess).getByText(THANKS).click(UI);
        await marksParagraph(page, textOf(page).getByText(THANKS));
        await picture(page, `${name}-01-paragraph`);

        // The mark is drawn over the document, not in it.
        const saved = extension === ".html" ? htmlBody(page) : editable(page);
        expect(await saved.locator('[data-slot="presence-marker"]').count()).toBe(0);

        // The click left the caret in the paragraph.
        await tess.keyboard.press("End");
        await tess.keyboard.type(" Merci !");
        await picture(tess, `${name}-03-other-side`);
        await isWarned(page, presenceMessages.alsoEditingDocument);
        await picture(page, `${name}-02-editing`);
      } finally {
        await close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.together.clash
  it(
    "warns that two saves of a document without strings mean choosing a version",
    async () => {
      const { page, tess, close } = await openForTwo({
        extension: ".adoc",
        content: `= Guide\n\n${PARAGRAPHS.join("\n\n")}\n`,
      });
      try {
        await isInDocument(page);
        await picture(page, "asciidoc-01-in-document");
        await codeBox(tess).click(UI);
        await tess.keyboard.type("Bonjour ");
        await isWarned(page, presenceMessages.alsoEditingWholeFile);
        await picture(page, "asciidoc-02-editing");
      } finally {
        await close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.together
  it.each([
    {
      extension: ".docx",
      content: () => ooxmlFixture("docx-basic"),
      edit: typeOnCanvas,
    },
    {
      extension: ".xlsx",
      content: async () => {
        const book = XLSX.utils.book_new();
        const sheet = XLSX.utils.aoa_to_sheet(PARAGRAPHS.map((text) => [text]));
        XLSX.utils.book_append_sheet(book, sheet, "Guide");
        return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
      },
      edit: typeOnCanvas,
    },
    {
      extension: ".pptx",
      content: () => ooxmlFixture("pptx-basic"),
      edit: (page: Page) =>
        page.locator("ol textarea:not([readonly])").first().pressSequentially("Bonjour", UI),
    },
  ])(
    "shows who is in a whole $extension file, and only calls it edited once they type",
    async ({ extension, content, edit }) => {
      const { page, tess, close } = await openForTwo({
        extension,
        content: (await content()) as Uint8Array<ArrayBuffer>,
        dropsStrings: true,
      });
      const name = extension.slice(1);
      const warning = page.getByRole("status").filter({
        hasText: uiText(presenceMessages.alsoEditingWholeFile, { names: TESS, count: 1 }),
      });
      try {
        await isInDocument(page);
        // Loading a file into its editor is not a change. Hers is loaded once she can type in it.
        await picture(page, `${name}-01-in-document`);
        expect(await warning.count()).toBe(0);
        await edit(tess);
        await visible(warning);
        await picture(page, `${name}-02-editing`);
        await picture(tess, `${name}-03-other-side`);
      } finally {
        await close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
