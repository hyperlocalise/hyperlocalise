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
 * HL-1932: correcting a document in File view, while looking at the page, slide or sheet. An
 * Office or PDF file has a field for each string beside its preview. A Markdown or HTML file is
 * edited as one document, and its changed paragraphs are saved as strings.
 */
import JSZip from "jszip";
import type { Dialog, Page, Response } from "playwright";
import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { contentEditorConflictNoticeMessages as conflictMessages } from "@/components/content-editor/conflicts/content-editor-conflict-notice.messages";
import { contentEditorFileViewMessages as fileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import {
  officeFieldText,
  officeTargetFromFieldText,
} from "@/components/content-editor/file-view/content-editor-office-segment-fields";
import { contentEditorQaSaveOverrideDialogMessages } from "@/components/content-editor/project-file/content-editor-qa-save-override-dialog.messages";
import { projectFileCatWorkspaceMessages as workspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { useContentEditorMutationsMessages } from "@/components/content-editor/project-file/use-content-editor-mutations.messages";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";

import { provisionWorkspaceMember, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  lockString,
  openSecondEditor,
  readTranslations,
  saveDraft,
  SAVED,
  seedStringsTask,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import {
  applyLayoutPreset,
  htmlDocument,
  markdownDocument,
  openUploadedDocument,
  showView,
  type UploadedDocumentOptions,
  type UploadedSegment,
} from "../helpers/document-fixture";
import { qaOverrideDialog } from "../helpers/editor-actions";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  resolveIdentityOrganizationAndUser,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { pdfFile } from "../helpers/pdf-file";
import { downloadTranslations, openFilesPage } from "../helpers/project-files";
import { uiPattern, uiText } from "../helpers/ui-text";
import { readWordFile, wordFile } from "../helpers/word-file";

const TEST_TIMEOUT_MS = 300_000;
const UI = { timeout: 30_000 };
/** Time for the preview to load the file again after a save. */
const PREVIEW = { timeout: 60_000, interval: 500 };
const WIDE = { width: 1440, height: 900 };
const FRENCH = "fr-FR";
const ARABIC = "ar-SA";

const WELCOME = "Welcome to the guide.";
const WELCOME_FR = "Bienvenue dans le guide.";
const TERMS = "Read the terms before you start.";
const TERMS_FR = "Lisez les conditions.";
const THANKS = "Thanks for reading.";
const THANKS_FR = "Merci de votre lecture.";
const PARAGRAPHS = [WELCOME, TERMS, THANKS];

type Uploaded = Awaited<ReturnType<typeof openUploadedDocument>>;
type DocumentExtension = ".md" | ".html";

const visible = (page: Page, text: string | RegExp) =>
  page
    .getByText(text)
    .first()
    .waitFor({ state: "visible", ...UI });

function keyOf(segments: readonly UploadedSegment[], sourceText: string) {
  const segment = segments.find((candidate) => candidate.sourceText === sourceText);
  if (!segment) throw new Error(`No string has the source "${sourceText}"`);
  return segment.key;
}

/** Waits until the project's translations in a language are these, by source text, and no others. */
async function expectTranslations(
  { projectId, segments }: Pick<Uploaded, "projectId" | "segments">,
  translations: Record<string, { text: string; status: string }>,
  locale = FRENCH,
) {
  const expected = Object.fromEntries(
    Object.entries(translations).map(([source, value]) => [keyOf(segments, source), value]),
  );
  await vi.waitFor(
    async () => expect(await readTranslations(projectId, locale)).toEqual(expected),
    SAVED,
  );
}

const draft = (text: string) => ({ text, status: "draft" });

/** The file in one language with drafts in it, as the Files page downloads it. */
async function download({ page, project, sourcePath }: Uploaded, locale = FRENCH) {
  await openFilesPage(page, project, sourcePath);
  return (await downloadTranslations(page, sourcePath, locale)).content;
}

/** Adds a member of the owner's workspace to the team that holds its projects. */
async function addColleague(
  owner: EmulatorIdentity,
  project: NativeProjectFixture,
  role: "admin" | "translator",
) {
  const identity = await provisionWorkspaceMember(owner, role);
  const { user } = await resolveIdentityOrganizationAndUser(identity);
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: user.id,
  });
  return { identity, userId: user.id };
}

/** Saves a string in the grid as a second person who has the same file open. */
async function saveAsColleague(uploaded: Uploaded, sourceText: string, text: string) {
  const { page, identity, project, sourcePath } = uploaded;
  const colleague = await addColleague(identity, project, "admin");
  const second = await openSecondEditor(page, colleague.identity, project, sourcePath);
  try {
    await showView(second.page, "grid");
    await saveDraft(second.page, editorRow(second.page, sourceText), text);
    await vi.waitFor(async () => {
      const translations = await readTranslations(project.projectId);
      expect(translations[keyOf(uploaded.segments, sourceText)]).toEqual(draft(text));
    }, SAVED);
  } finally {
    await second.context.close();
  }
}

/** Asks the browser to reload the page, and stays when it asks about the unsaved text. */
async function reloadAndStay(page: Page) {
  const [dialog] = await Promise.all([
    page.waitForEvent("dialog", UI),
    // Not `page.reload()`, which waits for a navigation that never comes.
    page.evaluate(() => setTimeout(() => location.reload(), 0)),
  ]);
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
}

// Office and PDF files: one field for each string.

/** The field of a string. Its label repeats on each slide or page, so go by its source text. */
const field = (page: Page, sourceText: string) =>
  page.getByPlaceholder(officeFieldText(sourceText), { exact: true });

/** Presses Save drafts, which must name this many. */
const saveFields = (page: Page, count: number) =>
  page
    .getByRole("button", {
      name: uiText(fileViewMessages.officeSaveDrafts, { count }),
      exact: true,
    })
    .click(UI);

const saysNotSaved = (page: Page, count: number) =>
  page
    .getByRole("alert")
    .filter({ hasText: uiText(fileViewMessages.officeSaveDraftsFailed, { count }) })
    .waitFor({ state: "visible", ...UI });

const isMarked = async (page: Page, sourceText: string) =>
  (await field(page, sourceText).getAttribute("aria-invalid")) === "true";

/** Office and PDF files open on the grid alone. The Visual layout puts File view before it. */
async function showFields(page: Page, sourceText: string) {
  await page.setViewportSize(WIDE);
  await applyLayoutPreset(page, "visual");
  await showView(page, "filePreview");
  await field(page, sourceText).waitFor({ state: "visible", ...UI });
}

async function openInFields(options: UploadedDocumentOptions) {
  const uploaded = await openUploadedDocument({ namePrefix: "File view E2E", ...options });
  await showFields(uploaded.page, uploaded.segments[0]!.sourceText);
  return uploaded;
}

/**
 * Runs `save`, then waits until the preview has loaded a file that passes the check. The pages,
 * slides and sheets are drawn on canvases, so this reads the file that they are drawn from.
 */
async function previewsAfter(
  page: Page,
  save: () => Promise<void>,
  check: (file: Buffer) => Promise<void>,
) {
  const files: Promise<Buffer | null>[] = [];
  const keep = (response: Response) => {
    const { pathname, searchParams } = new URL(response.url());
    if (pathname.endsWith("/files/translations/download") && searchParams.has("revision")) {
      // A file that a newer one replaces while it loads has no body.
      files.push(response.body().catch(() => null));
    }
  };
  page.on("response", keep);
  try {
    await save();
    await vi.waitFor(async () => {
      const file = await files.at(-1);
      if (!file) throw new Error("The preview has not loaded the saved text yet");
      await check(file);
    }, PREVIEW);
  } finally {
    page.off("response", keep);
  }
}

const wordText = async (file: Buffer) =>
  (await readWordFile(file)).paragraphs.map(({ text }) => text).join("\n");

/** The text on every slide, one paragraph a line. */
async function slideText(file: Buffer) {
  const zip = await JSZip.loadAsync(file);
  const slides = await Promise.all(
    zip.file(/^ppt\/slides\/slide\d+\.xml$/).map((slide) => slide.async("string")),
  );
  return slides
    .flatMap((xml) => xml.split("</a:p>"))
    .map((part) => [...part.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(([, text]) => text).join(""))
    .join("\n")
    .replaceAll("&amp;", "&");
}

function sheetRows(file: Buffer) {
  const book = XLSX.read(file, { type: "buffer" });
  return XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]!]!, { header: 1 });
}

function workbook(rows: (string | number)[][]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Plans");
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

const wordDocument = async (paragraphs: Parameters<typeof wordFile>[0]) =>
  Uint8Array.from(await wordFile(paragraphs));

const pdfText = async (file: Buffer) =>
  (await extractText(await getDocumentProxy(new Uint8Array(file)))).text;

type OfficeCase = {
  name: string;
  extension: ".docx" | ".pptx" | ".xlsx";
  content: () => Promise<Uint8Array<ArrayBuffer>>;
  /** The new text of two strings, by source text. */
  edits: Record<string, string>;
  /** Text of the file that nobody edits. */
  untouched: string;
  read: (file: Buffer) => Promise<string>;
};

const OFFICE_FILES: OfficeCase[] = [
  {
    name: "Word",
    extension: ".docx",
    content: () => wordDocument(PARAGRAPHS.map((text) => ({ text }))),
    edits: { [WELCOME]: WELCOME_FR, [THANKS]: THANKS_FR },
    untouched: TERMS,
    read: wordText,
  },
  {
    // The two strings are on different slides.
    name: "PowerPoint",
    extension: ".pptx",
    content: async () => Uint8Array.from(await ooxmlFixture("pptx-basic")),
    edits: { Welcome: "Bienvenue", "Price & plan": "Prix & formule" },
    untouched: "Ship faster today",
    read: slideText,
  },
  {
    name: "Excel",
    extension: ".xlsx",
    content: async () => workbook(PARAGRAPHS.map((text) => [text])),
    edits: { [WELCOME]: WELCOME_FR, [THANKS]: THANKS_FR },
    untouched: TERMS,
    read: async (file) => sheetRows(file).flat().join("\n"),
  },
];

// Markdown and HTML files: one document.

const DOCUMENTS: { extension: DocumentExtension; content: string }[] = [
  { extension: ".md", content: markdownDocument(PARAGRAPHS) },
  { extension: ".html", content: htmlDocument(PARAGRAPHS) },
];

/** The translated document, which can be typed in. */
function documentOn(page: Page, extension: DocumentExtension) {
  const label = uiText(fileViewMessages.targetHeading, { locale: FRENCH });
  return extension === ".html"
    ? page.frameLocator(`iframe[title="${label}"]`).locator("body")
    : page.getByRole("region", { name: label, exact: true }).locator('[contenteditable="true"]');
}

/** Puts the caret in a paragraph of one line. */
const clickParagraph = (page: Page, extension: DocumentExtension, text: string) =>
  documentOn(page, extension).getByText(text).click(UI);

/** Selects the line that the caret is in. */
async function selectLine(page: Page) {
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
}

async function replaceLine(page: Page, text: string) {
  await selectLine(page);
  await page.keyboard.type(text);
}

/** Saves at once, before the document saves itself. */
const saveDocument = (page: Page) => page.keyboard.press("ControlOrMeta+s");

const expectDocumentText = (page: Page, extension: DocumentExtension, text: string) =>
  vi.waitFor(
    async () => expect(await documentOn(page, extension).textContent()).toContain(text),
    PREVIEW,
  );

const saysParagraphsNotSaved = (page: Page) =>
  visible(page, uiPattern(workspaceMessages.documentDraftsNotSaved));

/** Translates the three paragraphs before the document opens. */
const seedParagraphs =
  (statusOfThanks: "draft" | "approved" = "draft"): UploadedDocumentOptions["beforeOpen"] =>
  (_page, { project, segments }) =>
    seedTranslations(project, FRENCH, {
      [keyOf(segments, WELCOME)]: { text: WELCOME_FR, status: "draft" },
      [keyOf(segments, TERMS)]: { text: TERMS_FR, status: "draft" },
      [keyOf(segments, THANKS)]: { text: THANKS_FR, status: statusOfThanks },
    });

describe("editing Office files in File view", () => {
  useE2eBrowser();

  it.each(OFFICE_FILES)(
    "saves two fields of a $name file as drafts, in the preview, the grid and the download",
    async ({ extension, content, edits, untouched, read }) => {
      const uploaded = await openInFields({ extension, content: await content() });
      const { page } = uploaded;
      const checkFile = async (file: Buffer) => {
        const text = await read(file);
        expect(text).toContain(untouched);
        for (const [source, translation] of Object.entries(edits)) {
          expect(text).toContain(translation);
          expect(text).not.toContain(source);
        }
      };

      for (const [source, translation] of Object.entries(edits)) {
        await field(page, source).fill(translation, UI);
      }
      await previewsAfter(page, () => saveFields(page, 2), checkFile);
      await expectTranslations(
        uploaded,
        Object.fromEntries(Object.entries(edits).map(([source, text]) => [source, draft(text)])),
      );

      await showView(page, "grid");
      for (const [source, translation] of Object.entries(edits)) {
        await editorRow(page, source)
          .filter({ hasText: translation })
          .waitFor({ state: "visible", ...UI });
      }
      await checkFile(await download(uploaded));
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "keeps a field over its limit marked and unsaved, and saves the other one",
    async () => {
      const [free, team] = ["Free plan", "Team plan"];
      const uploaded = await openInFields({
        extension: ".xlsx",
        content: workbook([
          ["Key", "Max length", "en-US", FRENCH],
          ["plan.free", 12, free, ""],
          ["plan.team", 40, team, ""],
        ]),
        segments: [free, team],
      });
      const { page } = uploaded;
      const tooLong = "Formule gratuite";
      await field(page, free).fill(tooLong, UI);
      await field(page, team).fill("Formule équipe", UI);
      await saveFields(page, 2);

      await visible(page, uiPattern(workspaceMessages.qaMustFixSave));
      await saysNotSaved(page, 1);
      // Must fix: nobody can save past it.
      expect(await qaOverrideDialog(page).count()).toBe(0);
      expect(await isMarked(page, free)).toBe(true);
      expect(await isMarked(page, team)).toBe(false);
      expect(await field(page, free).inputValue()).toBe(tooLong);
      await expectTranslations(uploaded, { [team]: draft("Formule équipe") });

      await field(page, free).fill("Gratuit");
      await saveFields(page, 1);
      await expectTranslations(uploaded, {
        [free]: draft("Gratuit"),
        [team]: draft("Formule équipe"),
      });
      await vi.waitFor(async () => expect(await isMarked(page, free)).toBe(false), SAVED);
      expect(sheetRows(await download(uploaded)).map((row) => row[3])).toEqual([
        FRENCH,
        "Gratuit",
        "Formule équipe",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "asks before it saves a field without its formatting tags, and keeps the tags' formatting",
    async () => {
      const uploaded = await openInFields({
        extension: ".docx",
        content: await wordDocument([
          { text: "Note: Save your work.", label: "Note:" },
          { text: THANKS },
        ]),
      });
      const { page, segments } = uploaded;
      const note = segments.find(({ sourceText }) => sourceText.includes("Save your work."))!;
      const noteField = officeFieldText(note.sourceText);
      expect(noteField).toContain("OX#0");

      await field(page, note.sourceText).fill("Remarque : enregistrez.", UI);
      await field(page, THANKS).fill(THANKS_FR);
      await saveFields(page, 2);
      const dialog = qaOverrideDialog(page);
      await dialog.waitFor({ state: "visible", ...UI });
      await dialog
        .getByRole("button", { name: uiText(contentEditorQaSaveOverrideDialogMessages.cancel) })
        .click();
      await visible(page, uiPattern(workspaceMessages.qaBlockedSave));
      await saysNotSaved(page, 1);
      expect(await isMarked(page, note.sourceText)).toBe(true);
      await expectTranslations(uploaded, { [THANKS]: draft(THANKS_FR) });

      const corrected = noteField
        .replace("Note:", "Remarque :")
        .replace("Save your work.", "Enregistrez.");
      await field(page, note.sourceText).fill(corrected);
      await saveFields(page, 1);
      await expectTranslations(uploaded, {
        [note.sourceText]: draft(officeTargetFromFieldText(corrected, note.sourceText)),
        [THANKS]: draft(THANKS_FR),
      });
      const { paragraphs } = await readWordFile(await download(uploaded));
      expect(paragraphs.map(({ text, bold }) => ({ text, bold }))).toEqual([
        { text: "Remarque : Enregistrez.", bold: "Remarque :" },
        { text: THANKS_FR, bold: "" },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "HL-1982: shows every translation when File view opens first, and keeps text a colleague saved since",
    async () => {
      const sources = [WELCOME, TERMS, "Pick a plan.", "Invite your team.", "Ask us.", THANKS];
      const translations = sources.map((_, index) => `Texte ${index + 1} en place.`);
      const uploaded = await openInFields({
        extension: ".docx",
        content: await wordDocument(sources.map((text) => ({ text }))),
        segments: sources,
        beforeOpen: (_page, { project, segments }) =>
          seedTranslations(
            project,
            FRENCH,
            Object.fromEntries(
              sources.map((source, index) => [
                keyOf(segments, source),
                { text: translations[index]!, status: "draft" as const },
              ]),
            ),
          ),
      });
      const { page } = uploaded;
      // The browser keeps the layout, so the grid is not on screen when the file opens again.
      await page.reload({ waitUntil: "domcontentloaded" });
      await field(page, WELCOME).waitFor({ state: "visible", ...UI });
      await vi.waitFor(async () => {
        const shown = await Promise.all(sources.map((text) => field(page, text).inputValue()));
        expect(shown).toEqual(translations);
      }, UI);

      await field(page, WELCOME).fill(WELCOME_FR);
      await field(page, THANKS).fill(THANKS_FR);
      const theirs = "Merci d'avoir lu.";
      await saveAsColleague(uploaded, THANKS, theirs);
      await saveFields(page, 2);

      await visible(page, uiText(useContentEditorMutationsMessages.translationChangedSinceLoaded));
      await saysNotSaved(page, 1);
      const seeded = Object.fromEntries(
        sources.map((source, index) => [source, draft(translations[index]!)]),
      );
      await expectTranslations(uploaded, {
        ...seeded,
        [WELCOME]: draft(WELCOME_FR),
        [THANKS]: draft(theirs),
      });
      // The typed text is still there to compare.
      expect(await field(page, THANKS).inputValue()).toBe(THANKS_FR);
      // In another tab, because this one has unsaved text.
      const other = await page.context().newPage();
      try {
        expect(await wordText(await download({ ...uploaded, page: other }))).toContain(theirs);
      } finally {
        await other.close();
      }

      // Saving again is the person's answer to the message.
      await saveFields(page, 1);
      await expectTranslations(uploaded, {
        ...seeded,
        [WELCOME]: draft(WELCOME_FR),
        [THANKS]: draft(THANKS_FR),
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "follows the grid's rules for locked and approved strings",
    async () => {
      const uploaded = await openInFields({
        extension: ".docx",
        content: await wordDocument(PARAGRAPHS.map((text) => ({ text }))),
        segments: PARAGRAPHS,
        beforeOpen: async (page, file) => {
          await seedParagraphs("approved")!(page, file);
          await lockString(
            file.project,
            file.segments.find(({ sourceText }) => sourceText === TERMS)!.id,
          );
        },
      });
      const { page, identity, project, segments, sourcePath } = uploaded;
      const seeded = {
        [WELCOME]: draft(WELCOME_FR),
        [TERMS]: draft(TERMS_FR),
        [THANKS]: { text: THANKS_FR, status: "approved" },
      };

      // A translator cannot change an approved string.
      const translator = await addColleague(identity, project, "translator");
      await seedStringsTask(project, {
        ownerUserId: translator.userId,
        keyIds: segments.map(({ id }) => id),
      });
      const second = await openSecondEditor(page, translator.identity, project, sourcePath);
      try {
        await showFields(second.page, WELCOME);
        expect(await field(second.page, TERMS).isEditable()).toBe(false);
        await field(second.page, THANKS).fill("Merci !");
        await saveFields(second.page, 1);
        await saysNotSaved(second.page, 1);
        await expectTranslations(uploaded, seeded);
      } finally {
        await second.context.close();
      }

      // Someone who can approve may, and the string goes back to review. Nobody edits a locked one.
      expect(await field(page, TERMS).isEditable()).toBe(false);
      await field(page, THANKS).fill("Merci !");
      await saveFields(page, 1);
      await expectTranslations(uploaded, { ...seeded, [THANKS]: draft("Merci !") });
      expect((await wordText(await download(uploaded))).split("\n")).toEqual([
        WELCOME_FR,
        TERMS_FR,
        "Merci !",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "asks before leaving with an unsaved field, and not once it is saved",
    async () => {
      const uploaded = await openInFields({
        extension: ".docx",
        content: await wordDocument(PARAGRAPHS.map((text) => ({ text }))),
      });
      const { page } = uploaded;
      await field(page, WELCOME).click(UI);
      await page.keyboard.type(WELCOME_FR);
      await reloadAndStay(page);
      expect(await field(page, WELCOME).inputValue()).toBe(WELCOME_FR);
      await expectTranslations(uploaded, {});

      await saveFields(page, 1);
      await expectTranslations(uploaded, { [WELCOME]: draft(WELCOME_FR) });
      await page
        .getByRole("button", {
          name: uiText(fileViewMessages.officeSaveDrafts, { count: 0 }),
          exact: true,
        })
        .waitFor({ state: "visible", ...UI });
      // Playwright would accept a question it has no listener for, so listen.
      const asked: string[] = [];
      const accept = (dialog: Dialog) => {
        asked.push(dialog.type());
        void dialog.accept();
      };
      page.on("dialog", accept);
      await page.reload({ waitUntil: "domcontentloaded" });
      page.off("dialog", accept);
      await vi.waitFor(
        async () => expect(await field(page, WELCOME).inputValue()).toBe(WELCOME_FR),
        UI,
      );
      expect(asked).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("editing Markdown and HTML files in File view", () => {
  useE2eBrowser();

  it.each(DOCUMENTS)(
    "saves only the string of the paragraph that changed in a $extension file",
    async ({ extension, content }) => {
      const uploaded = await openUploadedDocument({
        extension,
        content,
        segments: PARAGRAPHS,
        beforeOpen: seedParagraphs("approved"),
      });
      const { page } = uploaded;
      const corrected = "Lisez les conditions avant de commencer.";
      await clickParagraph(page, extension, TERMS_FR);
      await replaceLine(page, corrected);
      await saveDocument(page);
      await visible(page, uiText(workspaceMessages.documentDraftsSaved, { count: 1 }));
      await expectTranslations(uploaded, {
        [WELCOME]: draft(WELCOME_FR),
        [TERMS]: draft(corrected),
        [THANKS]: { text: THANKS_FR, status: "approved" },
      });

      await showView(page, "grid");
      await editorRow(page, TERMS)
        .filter({ hasText: corrected })
        .waitFor({ state: "visible", ...UI });
      const file = (await download(uploaded)).toString("utf8");
      for (const text of [WELCOME_FR, corrected, THANKS_FR]) expect(file).toContain(text);
      expect(file).not.toContain(TERMS_FR);
    },
    TEST_TIMEOUT_MS,
  );

  it.each(
    DOCUMENTS.flatMap((file) => [
      { ...file, change: "added" as const },
      { ...file, change: "removed" as const },
    ]),
  )(
    "lists a paragraph $change in a $extension file as kept in the file only",
    async ({ extension, content, change }) => {
      const uploaded = await openUploadedDocument({ extension, content, segments: PARAGRAPHS });
      const { page, segments } = uploaded;
      const added = "Un paragraphe de plus.";
      await clickParagraph(page, extension, THANKS);
      if (change === "added") {
        await page.keyboard.press("End");
        await page.keyboard.press("Enter");
        await page.keyboard.type(added);
      } else {
        await selectLine(page);
        await page.keyboard.press("Delete");
        await page.keyboard.press("Backspace");
      }
      await saveDocument(page);

      await visible(page, uiText(workspaceMessages.documentDraftsNotSaved, { count: 1 }));
      if (change === "removed") {
        await visible(
          page,
          uiText(workspaceMessages.documentDraftsNotSavedDetail, { keys: keyOf(segments, THANKS) }),
        );
      }
      await expectTranslations(uploaded, {});
      const file = (await download(uploaded)).toString("utf8");
      expect(file).toContain(TERMS);
      expect(file.includes(THANKS)).toBe(change === "added");
      expect(file.includes(added)).toBe(change === "added");
    },
    TEST_TIMEOUT_MS,
  );

  it.each(DOCUMENTS)(
    "HL-1980: leaves locked and approved strings of a $extension file as they are, in the download too",
    async ({ extension, content }) => {
      const uploaded = await openUploadedDocument({
        extension,
        content,
        segments: PARAGRAPHS,
        beforeOpen: async (page, file) => {
          await seedParagraphs("approved")!(page, file);
          await lockString(
            file.project,
            file.segments.find(({ sourceText }) => sourceText === TERMS)!.id,
          );
        },
      });
      const { page, identity, project, segments, sourcePath } = uploaded;
      const translator = await addColleague(identity, project, "translator");
      await seedStringsTask(project, {
        ownerUserId: translator.userId,
        keyIds: segments.map(({ id }) => id),
      });
      const second = await openSecondEditor(page, translator.identity, project, sourcePath);
      try {
        // A click on a locked paragraph makes the document read-only. The arrow keys do not.
        await clickParagraph(second.page, extension, WELCOME_FR);
        for (const text of ["Une phrase interdite.", "Une autre phrase interdite."]) {
          await second.page.keyboard.press("ArrowDown");
          await replaceLine(second.page, text);
        }
        await expectDocumentText(second.page, extension, "Une autre phrase interdite.");
        await saveDocument(second.page);
        await saysParagraphsNotSaved(second.page);
      } finally {
        await second.context.close();
      }

      await expectTranslations(uploaded, {
        [WELCOME]: draft(WELCOME_FR),
        [TERMS]: draft(TERMS_FR),
        [THANKS]: { text: THANKS_FR, status: "approved" },
      });
      const file = (await download(uploaded)).toString("utf8");
      for (const text of [WELCOME_FR, TERMS_FR, THANKS_FR]) expect(file).toContain(text);
      expect(file).not.toContain("interdite");
    },
    TEST_TIMEOUT_MS,
  );

  it.each(DOCUMENTS)(
    "HL-1983: keeps the text a colleague saved while a $extension file was open, in the download too",
    async ({ extension, content }) => {
      const uploaded = await openUploadedDocument({ extension, content, segments: PARAGRAPHS });
      const { page } = uploaded;
      await expectDocumentText(page, extension, THANKS);
      await saveAsColleague(uploaded, THANKS, THANKS_FR);

      await clickParagraph(page, extension, THANKS);
      await replaceLine(page, "Merci !");
      await saveDocument(page);
      const notice = page.getByTestId("content-editor-stale-file-notice");
      await notice.waitFor({ state: "visible", ...UI });
      await expectTranslations(uploaded, { [THANKS]: draft(THANKS_FR) });

      await notice.getByRole("button", { name: uiText(conflictMessages.takeTheirs) }).click();
      await expectDocumentText(page, extension, THANKS_FR);
      expect(await documentOn(page, extension).textContent()).not.toContain("Merci !");
      const file = (await download(uploaded)).toString("utf8");
      expect(file).toContain(THANKS_FR);
      expect(file).not.toContain("Merci !");
    },
    TEST_TIMEOUT_MS,
  );
});

describe("editing PDF files in File view", () => {
  useE2eBrowser();

  it(
    "shows every page, and puts a saved field in the preview and the download",
    async () => {
      const uploaded = await openInFields({
        extension: ".pdf",
        content: new Uint8Array(pdfFile({ pages: [WELCOME, THANKS] })),
        segments: [WELCOME, THANKS],
      });
      const { page } = uploaded;
      const pages = page.locator("canvas");
      await pages.first().waitFor({ state: "visible", ...UI });
      // A page is drawn when it is near the visible part.
      await pages.first().evaluate((canvas) => canvas.scrollIntoView({ block: "end" }));
      await vi.waitFor(async () => expect(await pages.count()).toBe(2), UI);

      const checkFile = async (file: Buffer) => {
        const [first, second] = await pdfText(file);
        expect(first).toContain(WELCOME);
        expect(second).toContain(THANKS_FR);
        expect(second).not.toContain(THANKS);
      };
      await field(page, THANKS).fill(THANKS_FR);
      await previewsAfter(page, () => saveFields(page, 1), checkFile);
      await expectTranslations(uploaded, { [THANKS]: draft(THANKS_FR) });
      await checkFile(await download(uploaded));
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "says why it cannot write a PDF in Arabic, and still saves the string",
    async () => {
      const uploaded = await openInFields({
        extension: ".pdf",
        content: new Uint8Array(pdfFile({ text: WELCOME })),
        segments: [WELCOME],
        targetLocales: [ARABIC],
      });
      const { page } = uploaded;
      const arabic = "مرحبا بكم";
      await field(page, WELCOME).fill(arabic);
      await saveFields(page, 1);
      await expectTranslations(uploaded, { [WELCOME]: draft(arabic) }, ARABIC);
      // The server gives the reason; the message is the editor's own when it gives none.
      await page
        .getByText("The target text uses a script this PDF export does not support.")
        .or(page.getByText(uiText(fileViewMessages.pdfScriptUnsupported)))
        .first()
        .waitFor({ state: "visible", ...UI });
    },
    TEST_TIMEOUT_MS,
  );
});
