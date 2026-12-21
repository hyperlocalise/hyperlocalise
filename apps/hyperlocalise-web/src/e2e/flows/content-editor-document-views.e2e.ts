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
import JSZip from "jszip";
import type { Locator, Page, Request as PlaywrightRequest, Route } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import { multilingualMessages } from "@/components/content-editor/multilingual/content-editor-multilingual.messages";
import { contentEditorTargetEditorMessages } from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorRowSizeMessages } from "@/components/content-editor/workspace/content-editor-row-size.messages";
import { db, schema } from "@/lib/database/client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { ooxmlFixture, type OoxmlFixtureName } from "@/lib/translation/ooxml/ooxml.fixture";

import { useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  chooseDisplayOption,
  editorRow,
  openContentEditor,
  openRow,
  readTranslations,
  SAVED,
  saveDraft,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import {
  applyLayoutPreset,
  htmlDocument,
  markdownDocument,
  openUploadedDocument,
  readSegments,
  showView,
} from "../helpers/document-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { downloadApprovedTranslations, openFilesPage } from "../helpers/project-files";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const EDITOR_TIMEOUT_MS = 30_000;
/** Time for the preview to load the file again after a save. */
const PREVIEW = { timeout: 30_000, interval: 500 };
const FRENCH = "fr-FR";

const WELCOME = "Welcome to the guide.";
const TERMS_END = "before you start.";
const THANKS = "Thanks for reading.";
const THANKS_FR = "Merci de votre lecture.";
/** Three paragraphs; the second has inline markup, which the import turns into placeholders. */
const HTML_PARAGRAPHS = [WELCOME, `Read the <b>terms</b> ${TERMS_END}`, THANKS];
const MARKDOWN_PARAGRAPHS = [WELCOME, `Read the **terms** ${TERMS_END}`, THANKS];

/** The hidden tokens the import puts in a segment for its inline tags, in order. */
const PLACEHOLDER = /\x1e[^\x1f]*\x1f/g;

const DOCUMENTS = [
  { extension: ".html", content: htmlDocument(HTML_PARAGRAPHS) },
  { extension: ".md", content: markdownDocument(MARKDOWN_PARAGRAPHS) },
] as const;

/** The label of the translated document's pane, for one language. */
function translatedLabel(locale: string) {
  return uiText(contentEditorFileViewMessages.targetHeading, { locale });
}

/**
 * The translated document in the preview: the HTML page's frame, or the Markdown editor's
 * pane. Either way, its text is read and clicked like a page's.
 */
function translatedDocument(page: Page, extension: ".html" | ".md", locale = FRENCH) {
  return extension === ".html"
    ? page.frameLocator(`iframe[title="${translatedLabel(locale)}"]`).locator("body")
    : page.getByRole("region", { name: translatedLabel(locale), exact: true });
}

async function expectPreviewText(page: Page, extension: ".html" | ".md", text: string) {
  await vi.waitFor(async () => {
    expect(await translatedDocument(page, extension).textContent()).toContain(text);
  }, PREVIEW);
}

function focusedRow(page: Page, text: string) {
  return editorRow(page, text).and(page.locator("[data-focused]"));
}

/** The segment whose source holds this text, with the placeholders of its inline tags. */
async function segmentWith(projectId: string, text: string) {
  const segment = (await readSegments(projectId)).find(({ sourceText }) =>
    sourceText.includes(text),
  );
  if (!segment) throw new Error(`No segment holds "${text}"`);
  return { ...segment, placeholders: segment.sourceText.match(PLACEHOLDER) ?? [] };
}

/** Saves translations straight to the database, as an import would. */
async function seedTranslations(
  project: NativeProjectFixture,
  rows: { translationKeyId: string; text: string }[],
  locale = FRENCH,
  status: "draft" | "approved" = "approved",
) {
  await db.insert(schema.projectTranslations).values(
    rows.map((row) => ({
      organizationId: project.organizationId,
      projectId: project.projectId,
      translationKeyId: row.translationKeyId,
      targetLocale: locale,
      text: row.text,
      status,
    })),
  );
}

async function waitForTranslation(
  projectId: string,
  key: string,
  expected: { text: string; status: string },
  locale = FRENCH,
) {
  await vi.waitFor(async () => {
    expect((await readTranslations(projectId, locale))[key]).toEqual(expected);
  }, SAVED);
}

/** The inline QA line under an open row's translation. */
/** Text as an Office part writes it between tags. */
function escapeXmlText(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function inlineQa(row: Locator) {
  return row.getByTestId("content-editor-inline-qa");
}

/** Visual files open with Compact rows, which leave out the QA box under a row: use Comfortable. */
async function useComfortableRows(page: Page) {
  await chooseDisplayOption(page, contentEditorRowSizeMessages.rowSizeGroup, "comfortable");
}

/** The name of a cell of the All languages table, and of the box it opens. */
function multilingualLabel(key: string, locale: string) {
  const language = formatLocaleDisplayName({ formatMessage: (message) => uiText(message) }, locale);
  return uiText(multilingualMessages.open, { key, language });
}

/** A closed cell of the All languages table: one string in one language. */
function multilingualCell(page: Page, key: string, locale: string) {
  return page.getByRole("button", { name: multilingualLabel(key, locale), exact: true });
}

/** Approved translations of a file in one language, as the Files page downloads them. */
async function downloadFile(page: Page, project: NativeProjectFixture, sourcePath: string) {
  await openFilesPage(page, project, sourcePath);
  return downloadApprovedTranslations(page, sourcePath, FRENCH);
}

describe("document preview, grid and All languages views", () => {
  useE2eBrowser();

  it.each(DOCUMENTS)(
    "shows a saved translation in the $extension preview, and a click in it opens its row",
    async ({ extension, content }) => {
      const { page, projectId } = await openUploadedDocument({ extension, content });
      // A document opens on its preview, which shows the source until a string is translated.
      await expectPreviewText(page, extension, THANKS);

      await showView(page, "grid");
      const thanks = editorRow(page, THANKS);
      await saveDraft(page, thanks, THANKS_FR);
      await approveTranslation(thanks);
      const { key } = await segmentWith(projectId, THANKS);
      await waitForTranslation(projectId, key, { text: THANKS_FR, status: "approved" });

      // Without a reload: the preview loads the file again once the string is saved.
      await showView(page, "filePreview");
      await expectPreviewText(page, extension, THANKS_FR);

      // A paragraph opens the row it shows, whichever row was open.
      for (const text of [WELCOME, TERMS_END]) {
        await showView(page, "filePreview");
        await translatedDocument(page, extension)
          .getByText(text)
          .click({ timeout: EDITOR_TIMEOUT_MS });
        await showView(page, "grid");
        await focusedRow(page, text).waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "saves from the grid as the database has it, and shows inline QA there",
    async () => {
      const { page, projectId } = await openUploadedDocument({
        extension: ".html",
        content: htmlDocument(HTML_PARAGRAPHS),
      });
      await showView(page, "grid");

      const thanks = editorRow(page, THANKS);
      await saveDraft(page, thanks, THANKS_FR);
      const { key } = await segmentWith(projectId, THANKS);
      await waitForTranslation(projectId, key, { text: THANKS_FR, status: "draft" });
      await vi.waitFor(async () => {
        expect(await thanks.textContent()).toContain(THANKS_FR);
      }, SAVED);

      // A translation that leaves out the paragraph's bold tags is flagged under its box.
      await useComfortableRows(page);
      const terms = editorRow(page, TERMS_END);
      await typeTranslation(page, terms, "Lisez les conditions avant de commencer.");
      await inlineQa(terms).waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "saves each language of a string from the All languages table, with its own status",
    async () => {
      const locales = [FRENCH, "de-DE", "es-ES"];
      const { page, project, projectId } = await openUploadedDocument({
        extension: ".md",
        content: markdownDocument(MARKDOWN_PARAGRAPHS),
        targetLocales: locales,
      });
      const { id, key } = await segmentWith(projectId, WELCOME);
      // German is already approved: saving the other two leaves it as it is.
      await seedTranslations(
        project,
        [{ translationKeyId: id, text: "Willkommen im Leitfaden." }],
        "de-DE",
      );
      await applyLayoutPreset(page, "all-languages");

      const texts: Record<string, string> = {
        [FRENCH]: "Bienvenue dans le guide.",
        "es-ES": "Bienvenido a la guía.",
      };
      for (const [locale, text] of Object.entries(texts)) {
        await multilingualCell(page, key, locale).click({ timeout: EDITOR_TIMEOUT_MS });
        // The open cell is a box with the cell's name.
        const box = page.getByRole("textbox", {
          name: multilingualLabel(key, locale),
          exact: true,
        });
        await box.click({ timeout: EDITOR_TIMEOUT_MS });
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.type(text);
        // Enter saves the cell and moves down a string.
        await page.keyboard.press("Enter");
      }

      for (const locale of locales) {
        const saved = await vi.waitFor(async () => {
          const row = (await readTranslations(projectId, locale))[key];
          expect(row?.text).toBe(locale === "de-DE" ? "Willkommen im Leitfaden." : texts[locale]);
          return row!;
        }, SAVED);
        if (locale === "de-DE") {
          expect(saved.status).toBe("approved");
        } else {
          expect(saved.status).not.toBe("approved");
        }
        // The cell shows the status the database has.
        await vi.waitFor(async () => {
          expect(await multilingualCell(page, key, locale).getAttribute("data-status")).toBe(
            saved.status,
          );
        }, SAVED);
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "shows a string saved in the grid in the preview and the All languages table without a reload",
    async () => {
      let goSvcQueue: Promise<PlaywrightRequest> | undefined;
      const { page, projectId, sourcePath } = await openUploadedDocument({
        extension: ".md",
        content: markdownDocument(MARKDOWN_PARAGRAPHS),
        targetLocales: [FRENCH, "de-DE"],
        beforeOpen: (opening) => {
          goSvcQueue = opening.waitForRequest(
            (r) => r.method() === "GET" && r.url().includes("/files/detail/cat/queue"),
          );
        },
      });
      // Gone after a reload.
      await page.evaluate(() => {
        (window as { noReload?: boolean }).noReload = true;
      });

      await showView(page, "grid");
      await saveDraft(page, editorRow(page, THANKS), THANKS_FR);
      const { key } = await segmentWith(projectId, THANKS);
      await waitForTranslation(projectId, key, { text: THANKS_FR, status: "draft" });

      // The preview writes drafts into the document too.
      await showView(page, "filePreview");
      await expectPreviewText(page, ".md", THANKS_FR);

      // Iris loads the preview from go-svc's own download route, which writes Markdown too.
      const queue = await goSvcQueue!;
      const authorization = await queue.headerValue("authorization");
      const base = queue.url().split("/files/detail/cat/queue")[0]!;
      const download = await fetch(
        `${base}/files/translations/download?${new URLSearchParams({ sourcePath, locale: FRENCH })}`,
        { headers: { authorization: authorization ?? "" } },
      );
      expect(download.status).toBe(200);
      expect(await download.text()).toContain(THANKS_FR);

      await applyLayoutPreset(page, "all-languages");
      const cell = multilingualCell(page, key, FRENCH);
      await vi.waitFor(async () => {
        expect(await cell.textContent()).toContain(THANKS_FR);
        expect(await cell.getAttribute("data-status")).toBe("draft");
      }, SAVED);

      expect(await page.evaluate(() => (window as { noReload?: boolean }).noReload === true)).toBe(
        true,
      );
    },
    TEST_TIMEOUT_MS,
  );

  it.each([
    {
      fixture: "docx-basic",
      extension: ".docx",
      strings: [
        { source: "Quarterly report", text: "Rapport trimestriel", part: "word/document.xml" },
        { source: "Cell text", text: "Texte de cellule", part: "word/document.xml" },
      ],
    },
    {
      fixture: "pptx-basic",
      extension: ".pptx",
      strings: [
        { source: "Welcome", text: "Bienvenue", part: "ppt/slides/slide2.xml" },
        { source: "Price & plan", text: "Prix et offre", part: "ppt/slides/slide1.xml" },
      ],
    },
  ] as const)(
    "writes two translated segments of a $extension file into their places in the download",
    async ({ fixture, extension, strings }) => {
      const bytes = new Uint8Array(await ooxmlFixture(fixture as OoxmlFixtureName));
      const { page, project, projectId, sourcePath } = await openUploadedDocument({
        extension,
        content: bytes,
      });
      await showView(page, "grid");

      for (const { source, text } of strings) {
        const row = editorRow(page, source);
        await saveDraft(page, row, text);
        await approveTranslation(row);
        const { key } = await segmentWith(projectId, source);
        await waitForTranslation(projectId, key, { text, status: "approved" });
      }

      const download = await downloadFile(page, project, sourcePath);
      // The download is a whole Office package, not only saved bytes.
      const zip = await JSZip.loadAsync(download.content);
      for (const { source, text, part } of strings) {
        const xml = await zip.file(part)?.async("string");
        expect(xml, part).toBeDefined();
        expect(xml).toContain(text);
        expect(xml).not.toContain(`>${escapeXmlText(source)}<`);
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "never runs script or event markup saved in a translation, in the preview or the download",
    async () => {
      const { page, project, projectId, sourcePath } = await openUploadedDocument({
        extension: ".html",
        content: htmlDocument(HTML_PARAGRAPHS),
      });
      const dialogs: string[] = [];
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss();
      });

      const welcome = await segmentWith(projectId, WELCOME);
      const thanks = await segmentWith(projectId, THANKS);
      await seedTranslations(project, [
        { translationKeyId: welcome.id, text: "<script>alert(1)</script>" },
        { translationKeyId: thanks.id, text: "<img src=x onerror=alert(1)>" },
      ]);
      await openContentEditor(page, project, sourcePath);

      const preview = page.locator(`iframe[title="${translatedLabel(FRENCH)}"]`);
      await preview.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      expect(await preview.getAttribute("sandbox")).not.toContain("allow-scripts");
      const frame = page.frameLocator(`iframe[title="${translatedLabel(FRENCH)}"]`);
      // A translation that adds markup is not written; its paragraph keeps the source.
      await expectPreviewText(page, ".html", WELCOME);
      await expectPreviewText(page, ".html", THANKS);
      expect(await frame.locator("script").count()).toBe(0);
      expect(await frame.locator("img[onerror]").count()).toBe(0);

      const download = (await downloadFile(page, project, sourcePath)).content.toString("utf8");
      expect(download).not.toContain("<script");
      expect(download).not.toContain("onerror");
      expect(download).toContain(`<p>${WELCOME}</p>`);
      expect(download).toContain(`<p>${THANKS}</p>`);
      expect(dialogs).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "flags a translation that drops a closing tag, and downloads a valid document",
    async () => {
      const { page, project, projectId, sourcePath } = await openUploadedDocument({
        extension: ".html",
        content: htmlDocument(HTML_PARAGRAPHS),
      });
      const terms = await segmentWith(projectId, TERMS_END);
      expect(terms.placeholders).toHaveLength(2);
      const [open] = terms.placeholders;
      await seedTranslations(project, [
        { translationKeyId: terms.id, text: `Lisez les ${open}conditions avant de commencer.` },
      ]);
      await openContentEditor(page, project, sourcePath);

      await showView(page, "grid");
      await useComfortableRows(page);
      const row = editorRow(page, TERMS_END);
      await openRow(row);
      await inlineQa(row).waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });

      const download = (await downloadFile(page, project, sourcePath)).content.toString("utf8");
      // The paragraph keeps the source, so every tag the page opens it also closes.
      expect(download).toContain(`<p>${HTML_PARAGRAPHS[1]}</p>`);
      expect(download.match(/<b>/g)).toHaveLength(download.match(/<\/b>/g)?.length ?? 0);
      expect(download.match(/<p>/g)).toHaveLength(download.match(/<\/p>/g)?.length ?? 0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "shows an error in the preview alone when the translated file does not load",
    async () => {
      // The tests share one page: the failing route goes once this test is done.
      const failing = "**/files/translations/download?**";
      const fail = (route: Route) => route.fulfill({ status: 500, body: "broken" });
      let routedPage: Page | undefined;
      try {
        const { page, projectId } = await openUploadedDocument({
          extension: ".html",
          content: htmlDocument(HTML_PARAGRAPHS),
          beforeOpen: async (page) => {
            routedPage = page;
            await page.route(failing, fail);
          },
        });
        await page
          .getByText(uiText(contentEditorFileViewMessages.documentLoadFailed))
          .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });

        await showView(page, "grid");
        await saveDraft(page, editorRow(page, THANKS), THANKS_FR);
        const { key } = await segmentWith(projectId, THANKS);
        await waitForTranslation(projectId, key, { text: THANKS_FR, status: "draft" });
      } finally {
        await routedPage?.unroute(failing, fail);
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "writes an Arabic translation right to left, with its tags in order",
    async () => {
      const ARABIC = "ar-SA";
      const paragraphs = [WELCOME, `Read the <b>terms</b> before you <i>start</i>.`];
      const { page, project, projectId, sourcePath } = await openUploadedDocument({
        extension: ".html",
        content: htmlDocument(paragraphs),
        targetLocales: [ARABIC],
      });
      const terms = await segmentWith(projectId, "before you");
      expect(terms.placeholders).toHaveLength(4);
      const [boldOpen, boldClose, italicOpen, italicClose] = terms.placeholders;
      await seedTranslations(
        project,
        [
          {
            translationKeyId: terms.id,
            text: `اقرأ ${boldOpen}الشروط${boldClose} قبل ${italicOpen}البدء${italicClose}.`,
          },
        ],
        ARABIC,
      );
      await openContentEditor(page, project, sourcePath, undefined, ARABIC);

      const frame = page.frameLocator(`iframe[title="${translatedLabel(ARABIC)}"]`);
      await vi.waitFor(async () => {
        expect(await frame.locator("html").getAttribute("dir")).toBe("rtl");
        const body = (await frame.locator("body").innerHTML()) ?? "";
        const bold = body.indexOf("<b>الشروط</b>");
        const italic = body.indexOf("<i>البدء</i>");
        expect(bold).toBeGreaterThanOrEqual(0);
        expect(italic).toBeGreaterThan(bold);
      }, PREVIEW);

      await showView(page, "grid");
      const row = editorRow(page, "before you");
      await openRow(row);
      const box = row.getByRole("textbox", {
        name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
      });
      expect(await box.evaluate((element) => getComputedStyle(element).direction)).toBe("rtl");
    },
    TEST_TIMEOUT_MS,
  );
});
