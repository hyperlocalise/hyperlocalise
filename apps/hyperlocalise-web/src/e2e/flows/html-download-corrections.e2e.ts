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
import { eq } from "drizzle-orm";
import JSZip from "jszip";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { selectionResult } from "../helpers/done-mark";
import { contentEditorImportDialogMessages } from "../../packages/content-editor/importing-and-exporting/import-dialog.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { db, schema } from "@/lib/database/client";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";

import { useE2eBrowser } from "../fixtures/browser";
import {
  editTargetAroundTags,
  editTargets,
  exportXliff,
  importXliff,
  importResult,
} from "../helpers/bilingual-files";
import {
  approveAllTranslations,
  approveButton,
  editorRow,
  openContentEditor,
  openRow,
  SAVED,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  htmlDocument,
  markdownDocument,
  openUploadedDocument,
  showView,
} from "../helpers/document-fixture";
import { readFileStrings } from "../helpers/file-settings";
import {
  downloadTranslations,
  openFilesPage,
  translateFileAndWait,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

/** Imports, a job or two, the editor and downloads. */
const TEST_TIMEOUT_MS = 480_000;
const EDITOR_TIMEOUT_MS = 30_000;
const CURSOR_SETTLES_MS = 250;
const FRENCH = "fr-FR";
/** What the AI mock puts before each translation. */
const machine = (source: string) => `[${FRENCH}] ${source}`;

const WELCOME = "Welcome to the trip planner";
/** A sentence with a link, without its tags. The Word fixture has the same one. */
const TERMS = "Read the terms before you sign up.";
/** The same sentence in Markdown, where only the link is a tag: bold stays as text. */
const MARKDOWN_TERMS = "Read the **terms** before you sign up.";
const BAG = "Every bag is waterproof";
const NEW = "New this week";
const HTML_TERMS =
  'Read the <b>terms</b> before you <a href="https://shop.example.com/join">sign up</a>.';
const HTML_TERMS_CORRECTED =
  'Lisez les <b>conditions</b> avant de vous <a href="https://shop.example.com/join">inscrire</a>.';
/** The correction of the job's translation of `TERMS`, between its tags. */
const TERMS_CORRECTION = {
  [machine("Read the ")]: "Lisez les ",
  terms: "conditions",
  " before you ": " avant de vous ",
  "sign up": "inscrire",
};

type OpenedDocument = Awaited<ReturnType<typeof openUploadedDocument>>;

/** A string without the hidden tokens of its inline tags. */
const withoutTags = (text: string) => text.replace(/\x1e[^\x1f]*\x1f/g, "");

const corrected = (text: string) =>
  Object.entries(TERMS_CORRECTION).reduce((result, [from, to]) => result.replace(from, to), text);

const htmlPage = (paragraphs: readonly string[]) =>
  openUploadedDocument({
    extension: ".html",
    content: htmlDocument(paragraphs),
    namePrefix: "HTML corrections E2E",
  });

/** The file's visible strings with their French translations, in reading order. */
async function readFrench({ projectId, sourcePath }: OpenedDocument) {
  return Object.values(await readFileStrings(projectId, sourcePath, FRENCH))
    .filter(({ isHidden }) => !isHidden)
    .map(({ id, sourceText, text, status }) => ({ id, sourceText, text, status }));
}

/** Who wrote each French translation: a machine, a person and so on. By string id. */
async function readOrigins(projectId: string) {
  const rows = await db
    .select({
      id: schema.projectTranslations.translationKeyId,
      origin: schema.projectTranslations.origin,
    })
    .from(schema.projectTranslations)
    .where(eq(schema.projectTranslations.projectId, projectId));
  return Object.fromEntries(rows.map(({ id, origin }) => [id, origin]));
}

/** Has AI translate the file, which must work, and opens its strings in the editor. */
async function translateAndOpen(document: OpenedDocument) {
  const { page, project, sourcePath } = document;
  const jobs = await translateFileAndWait(page, project, sourcePath);
  expect(jobs.map(({ status }) => status)).toEqual(["succeeded"]);
  const strings = await readFrench(document);
  expect(strings.map(({ text, status }) => ({ text, status }))).toEqual(
    strings.map(({ sourceText }) => ({ text: machine(sourceText), status: "needs_review" })),
  );
  await openGrid(document);
  return strings;
}

async function openGrid({ page, project, sourcePath }: OpenedDocument) {
  await openContentEditor(page, project, sourcePath);
  await showView(page, "grid");
}

/** The file from Download translations, with drafts in it. */
async function downloadFrench({ page, project, sourcePath }: OpenedDocument) {
  await openFilesPage(page, project, sourcePath);
  return (await downloadTranslations(page, sourcePath, FRENCH)).content;
}

const downloadFrenchText = async (document: OpenedDocument) =>
  (await downloadFrench(document)).toString("utf8");

async function waitForImport(page: Page, imported: number) {
  await selectionResult(
    page,
    uiPattern(contentEditorImportDialogMessages.importSuccess, { imported }),
  )
    .first()
    .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
}

/**
 * Types over the start and the end of an open row's translation, and leaves what is between them,
 * such as a link, as it is.
 */
async function typeAroundTags(
  page: Page,
  row: Locator,
  { start, end }: Record<"start" | "end", { from: string; to: string }>,
) {
  await row
    .getByRole("textbox", { name: uiText(contentEditorTargetEditorMessages.targetTranslationAria) })
    .click();
  await putCursorAt(page, "ArrowRight");
  for (const _ of end.from) await page.keyboard.press("Backspace");
  await page.keyboard.type(end.to);
  await putCursorAt(page, "ArrowLeft");
  for (const _ of start.from) await page.keyboard.press("Delete");
  await page.keyboard.type(start.to);
}

/** Puts the cursor at one end of the text in focus: an arrow key does so after Select all. */
async function putCursorAt(page: Page, arrow: "ArrowLeft" | "ArrowRight") {
  for (const key of ["ControlOrMeta+a", arrow]) {
    await page.keyboard.press(key);
    // The text box hears about a new selection a moment later. Until then, Backspace would
    // still delete what was selected before.
    await page.waitForTimeout(CURSOR_SETTLES_MS);
  }
}

/** Adds these French translations to the file's strings, in reading order. */
async function seedFrench(
  document: OpenedDocument,
  texts: readonly string[],
  status: NonNullable<SeededString["status"]>,
) {
  expect(document.segments).toHaveLength(texts.length);
  await seedTranslations(
    document.project,
    FRENCH,
    Object.fromEntries(
      document.segments.map(({ key }, index) => [key, { text: texts[index]!, status }]),
    ),
  );
}

/** Uploads a new version of the page and waits until its strings are these paragraphs. */
async function uploadVersion(document: OpenedDocument, paragraphs: readonly string[]) {
  await document.upload(htmlDocument(paragraphs));
  return vi.waitFor(async () => {
    const strings = await readFrench(document);
    expect(strings.map(({ sourceText }) => sourceText)).toEqual(paragraphs);
    return strings;
  }, BACKGROUND_WORK);
}

/** The Word file's text, with the bold and linked words it holds. */
async function readWordFile(content: Buffer) {
  const xml = await (await JSZip.loadAsync(content)).file("word/document.xml")!.async("string");
  const textIn = (part: string) =>
    [...part.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(([, text]) => text).join("");
  return {
    text: textIn(xml),
    bold: (xml.match(/<w:r>(?:(?!<\/w:r>)[\s\S])*<w:b\/>[\s\S]*?<\/w:r>/g) ?? []).map(textIn),
    links: (xml.match(/<w:hyperlink\b[\s\S]*?<\/w:hyperlink>/g) ?? []).map(textIn),
  };
}

const FORMATS = [
  {
    extension: ".html",
    termsText: TERMS,
    content: async () => htmlDocument([WELCOME, HTML_TERMS, BAG]),
    expectDownload: async (content: Buffer) => {
      expect(content.toString("utf8")).toBe(
        htmlDocument([machine(WELCOME), HTML_TERMS_CORRECTED, machine(BAG)], FRENCH),
      );
    },
  },
  {
    extension: ".md",
    termsText: MARKDOWN_TERMS,
    content: async () =>
      markdownDocument([
        WELCOME,
        "Read the **terms** before you [sign up](https://shop.example.com/join).",
        BAG,
      ]),
    expectDownload: async (content: Buffer) => {
      expect(content.toString("utf8")).toBe(
        markdownDocument([
          machine(WELCOME),
          "Lisez les **conditions** avant de vous [inscrire](https://shop.example.com/join).",
          machine(BAG),
        ]),
      );
    },
  },
  {
    extension: ".docx",
    termsText: TERMS,
    content: async () => new Uint8Array(await ooxmlFixture("docx-basic")),
    expectDownload: async (content: Buffer) => {
      const { text, bold, links } = await readWordFile(content);
      expect(text).toContain("Lisez les conditions avant de vous inscrire.");
      expect(bold).toContain("conditions");
      expect(links).toEqual(["inscrire"]);
      expect(text).toContain(machine("Quarterly report"));
      expect(text).toContain(machine("Cell text"));
    },
  },
] as const;

describe("correcting a translated document", () => {
  useE2eBrowser();

  // @journey offline.html
  it.each(FORMATS)(
    "puts a sentence corrected in an XLIFF file, with its link, in the $extension download",
    async ({ extension, termsText, content, expectDownload }) => {
      const document = await openUploadedDocument({
        extension,
        content: await content(),
        namePrefix: "XLIFF corrections E2E",
      });
      const { page, projectId } = document;
      const before = await translateAndOpen(document);
      const terms = before.find(({ sourceText }) => withoutTags(sourceText) === termsText)!;
      const originsBefore = await readOrigins(projectId);
      expect(new Set(Object.values(originsBefore))).toEqual(new Set(["machine"]));

      const xliff = await exportXliff(page);
      await importXliff(page, editTargetAroundTags(xliff, machine(termsText), TERMS_CORRECTION));

      await waitForImport(page, 1);
      // An import leaves what it changes in review, and every other string is still the job's.
      expect(await readFrench(document)).toEqual(
        before.map((string) =>
          string.id === terms.id ? { ...string, text: corrected(terms.text!) } : string,
        ),
      );
      expect(await readOrigins(projectId)).toEqual({
        ...originsBefore,
        [terms.id]: expect.any(String),
      });
      await expectDownload(await downloadFrench(document));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey deliver.file.html
  it(
    "keeps a correction typed in the editor in the HTML download, also after another job",
    async () => {
      const link = '<a href="https://shop.example.com/guide">guide</a>';
      const document = await htmlPage([WELCOME, `Read our ${link} before you leave.`, BAG]);
      const { page, project, sourcePath } = document;
      const before = await translateAndOpen(document);
      const guide = before[1]!;

      const row = editorRow(page, "before you leave.");
      await openRow(row);
      await typeAroundTags(page, row, {
        start: { from: machine("Read our "), to: "Consultez notre " },
        end: { from: " before you leave.", to: " avant de partir." },
      });
      await approveButton(row).click({ timeout: EDITOR_TIMEOUT_MS });

      const after = before.map((string) =>
        string.id === guide.id
          ? {
              ...string,
              text: guide
                .text!.replace(machine("Read our "), "Consultez notre ")
                .replace(" before you leave.", " avant de partir."),
              status: "approved",
            }
          : string,
      );
      await vi.waitFor(async () => {
        expect(await readFrench(document)).toEqual(after);
      }, SAVED);
      const correctedPage = htmlDocument(
        [machine(WELCOME), `Consultez notre ${link} avant de partir.`, machine(BAG)],
        FRENCH,
      );
      expect(await downloadFrenchText(document)).toBe(correctedPage);

      const jobs = await translateFileAndWait(page, project, sourcePath);
      expect(jobs.map(({ status }) => status)).toEqual(["succeeded"]);
      expect(await readFrench(document)).toEqual(after);
      expect(await downloadFrenchText(document)).toBe(correctedPage);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.html
  it(
    "skips and names an XLIFF row that lost its tags, and keeps the text it had",
    async () => {
      const document = await htmlPage([WELCOME, HTML_TERMS, BAG]);
      const { page, projectId, sourcePath } = document;
      const before = await translateAndOpen(document);
      const keys = Object.keys(await readFileStrings(projectId, sourcePath, FRENCH));

      const xliff = await exportXliff(page);
      await importXliff(
        page,
        editTargets(xliff, {
          [machine(WELCOME)]: "Bienvenue",
          [machine(TERMS)]: "Lisez les conditions avant de vous inscrire.",
        }),
      );

      await importResult(
        page,
        uiPattern(contentEditorImportDialogMessages.importTagMismatch, {
          count: 1,
          keys: keys[1]!,
        }),
      ).waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      expect(
        await importResult(
          page,
          uiPattern(contentEditorImportDialogMessages.importSuccess, { imported: 1 }),
        ).count(),
      ).toBe(1);
      expect(await readFrench(document)).toEqual([
        { ...before[0], text: "Bienvenue" },
        before[1],
        before[2],
      ]);
      expect(await downloadFrenchText(document)).toBe(
        htmlDocument(["Bienvenue", machine(HTML_TERMS), machine(BAG)], FRENCH),
      );
    },
    TEST_TIMEOUT_MS,
  );
});

describe("uploading a new version of a translated HTML page", () => {
  useE2eBrowser();

  // @journey deliver.file.html
  it(
    "keeps each approved translation with its sentence when a paragraph comes in above",
    async () => {
      const sources = [WELCOME, HTML_TERMS, BAG];
      const document = await htmlPage(sources);
      const { page, projectId } = document;
      // The job's text for the sentence with tags, so that its translation has them too.
      const french = ["Bienvenue", machine(document.segments[1]!.sourceText), "Sacs"];
      await seedFrench(document, french, "needs_review");
      await openGrid(document);
      await approveAllTranslations(page, projectId, sources.length);
      const approved = await readFrench(document);

      await document.upload(htmlDocument([NEW, ...sources]));

      await vi.waitFor(async () => {
        expect(await readFrench(document)).toEqual([
          { id: expect.any(String), sourceText: NEW, text: null, status: null },
          ...approved,
        ]);
      }, BACKGROUND_WORK);
      expect(await downloadFrenchText(document)).toBe(
        htmlDocument([NEW, "Bienvenue", machine(HTML_TERMS), "Sacs"], FRENCH),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey deliver.file.html
  it(
    "moves translations with their sentences when two swap places and one goes",
    async () => {
      const [first, second, removed, last] = ["Small bag", "Large bag", "Sold out", "See you soon"];
      const document = await htmlPage([first!, second!, removed!, last!]);
      await seedFrench(document, ["Petit sac", "Grand sac", "Épuisé", "À bientôt"], "approved");
      const [small, large, , soon] = await readFrench(document);

      expect(await uploadVersion(document, [second!, first!, last!])).toEqual([large, small, soon]);

      expect(await downloadFrenchText(document)).toBe(
        htmlDocument(["Grand sac", "Petit sac", "À bientôt"], FRENCH),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey deliver.file.html
  it(
    "keeps a translation of its own for each copy of a sentence",
    async () => {
      const document = await htmlPage(["Shop now", BAG, "Shop now"]);
      await seedFrench(document, ["Acheter", "Sacs", "Voir la boutique"], "approved");
      const [top, bag, bottom] = await readFrench(document);
      expect(await downloadFrenchText(document)).toBe(
        htmlDocument(["Acheter", "Sacs", "Voir la boutique"], FRENCH),
      );

      const [, ...kept] = await uploadVersion(document, [NEW, "Shop now", BAG, "Shop now"]);

      expect(kept).toEqual([top, bag, bottom]);
      expect(await downloadFrenchText(document)).toBe(
        htmlDocument([NEW, "Acheter", "Sacs", "Voir la boutique"], FRENCH),
      );
    },
    TEST_TIMEOUT_MS,
  );
});
