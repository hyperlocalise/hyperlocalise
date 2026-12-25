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
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { dictionaryActivityMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-activity-sheet.messages";
import { dictionaryDeleteDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-delete-dialog.messages";
import { dictionaryDetailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-detail-page-content.messages";
import { fileDropAreaMessages } from "@/components/ui/file-drop-area.messages";
import { dictionaryImportMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-import.messages";
import { dictionaryProjectsPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-projects-panel.messages";
import { dictionaryWordsPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-words-panel.messages";
import { dictionaryStatusMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/_components/dictionary-status.messages";
import { contentEditorAddToDictionaryMessages } from "@/components/content-editor/editor/content-editor-add-to-dictionary.messages";
import { spellcheckDictionaryContextMessages } from "@/components/content-editor/project-file/spellcheck-dictionary-context.messages";
import { loadErrorMessages } from "@/components/ui/load-error.messages";

import { getE2ePage, loginAsAdmin, openDialog, useE2eBrowser } from "../fixtures/browser";
import { fullName, uniqueName, waitForActivityEvents } from "../helpers/activity-log-fixture";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  SAVED,
  seedSourceFile,
  seedTranslations,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  addDictionaryWord,
  assignDictionaryProject,
  chooseDictionaryLocale,
  countDictionaryWords,
  editorChecks,
  expectEditorFlags,
  fillDictionary,
  openDictionary,
  openEditorChecks,
  readDictionaries,
  scanForMisspellings,
  seedDictionary,
  seedDictionaryWords,
  waitForDictionary,
  waitForFlaggedWords,
} from "../helpers/dictionary-fixture";
import { deleteDialog } from "../helpers/delete-dialog";
import { failRequests } from "../helpers/failing-requests";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import { downloadWith, UI_WAIT } from "../helpers/glossary-interchange-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { chooseMenuItem, csvFile, waitForPathId } from "../helpers/library-fixture";
import { selectionBar } from "../helpers/selection-bar";
import { languageOptionText, uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
/** The same invented names as `dictionaries.e2e.ts`. `Vexqil` is never accepted. */
const PRODUCT = "Zorblax";
const CONTROL = "Vexqil";
const KEY = "product.open";
const SOURCE_TEXT = "Open the product to continue.";
const TOO_LONG = "Zorblax".repeat(10);
/** The most words a dictionary can hold: `dictionaryMaxWords` in go-svc. */
const MAX_WORDS = 20_000;

/** Signs in to a new workspace with a project whose file has these strings in French. */
async function provisionWorld(strings: readonly SeededString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(identity, strings, {
    targetLocales: ["fr-FR", "de-DE"],
  });
  return {
    page,
    identity,
    project,
    slug: project.organizationSlug,
    organizationId: project.organizationId,
    sourcePath: file.sourcePath,
    string: { project, sourcePath: file.sourcePath, sourceText: SOURCE_TEXT },
  };
}

function button(scope: Page | Locator, name: string) {
  return scope.getByRole("button", { name, exact: true });
}

function moreActions(page: Page) {
  return button(page, uiText(dictionaryDetailMessages.moreActions));
}

/** The words a dictionary has, as `locale word`. */
async function readWords(organizationId: string, dictionaryName: string) {
  const dictionary = (await readDictionaries(organizationId)).find(
    ({ name }) => name === dictionaryName,
  );
  return dictionary!.words.map(({ locale, word }) => `${locale} ${word}`);
}

async function openAddMany(page: Page) {
  return openDialog(
    page,
    button(page, uiText(dictionaryDetailMessages.addMany)),
    uiText(dictionaryImportMessages.addManyTitle),
  );
}

async function openImport(page: Page) {
  return openDialog(
    page,
    button(page, uiText(dictionaryDetailMessages.importWords)),
    uiText(dictionaryImportMessages.importTitle),
  );
}

/** The choice between the locales that the file names and the open one. */
function importIntoField(dialog: Locator) {
  return dialog.getByRole("combobox", {
    name: uiText(dictionaryImportMessages.importInto),
    exact: true,
  });
}

/** Takes the chosen file out of the import dialog, so that another can be chosen. */
function removeImportFile(dialog: Locator, name: string) {
  return button(dialog, uiText(fileDropAreaMessages.removeFile, { name })).click();
}

/** Starts the import in the open dialog, and returns the panel that reports it. */
async function importChosenFile(page: Page, dialog: Locator, imported: number) {
  await button(dialog, uiText(dictionaryImportMessages.importWords)).click();
  await dialog.waitFor({ state: "hidden", ...UI_WAIT });
  const result = page
    .getByRole("status")
    .filter({ hasText: uiText(dictionaryImportMessages.resultTitle, { count: imported }) });
  await result.waitFor({ state: "visible", ...UI_WAIT });
  return result;
}

/** A line that an import or Add many skips, with the reason it shows. */
function skippedLine(scope: Locator, line: number, word: string, reason: string) {
  return scope
    .getByRole("listitem")
    .filter({ hasText: uiText(dictionaryImportMessages.lineNumber, { line }) })
    .filter({ hasText: word })
    .filter({ hasText: reason });
}

async function tickWords(page: Page, words: readonly string[]) {
  for (const word of words) {
    await page
      .getByRole("checkbox", { name: uiText(dictionaryWordsPanelMessages.selectWord, { word }) })
      .click();
  }
  await selectionBar(page, words.length).waitFor({ state: "visible", ...UI_WAIT });
}

/** The button under the spelling warning of the open string's word. */
function addToDictionaryButton(page: Page, word: string) {
  return editorChecks(page)
    .getByRole("listitem")
    .filter({ hasText: `"${word}" may be misspelled` })
    .getByRole("button", { name: uiText(contentEditorAddToDictionaryMessages.trigger) });
}

/** Opens "Add to dictionary" for a flagged word of the open string. */
async function openAddToDictionary(page: Page, word: string) {
  await addToDictionaryButton(page, word).click();
  // The language is a flag, a code and a name for screen readers.
  const popover = page
    .getByRole("dialog")
    .filter({ hasText: uiPattern(contentEditorAddToDictionaryMessages.title, { word }) })
    .filter({ hasText: "fr-FR" });
  await popover.waitFor({ state: "visible", ...UI_WAIT });
  return popover;
}

function addWordButton(popover: Locator) {
  return button(popover, uiText(contentEditorAddToDictionaryMessages.add));
}

describe("Managing a spellcheck dictionary", () => {
  useE2eBrowser();

  // @journey qa.dictionary.manage
  it(
    "accepts its words only while it is active, and cannot be changed while archived",
    async () => {
      const { page, project, slug, organizationId, string } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT, text: `Ouvrez ${PRODUCT} et ${CONTROL}.` },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
      });
      expect(await scanForMisspellings(page, project)).toEqual([`${KEY} fr-FR ${CONTROL}`]);

      const auth = await captureGoSvcAuth(page, new RegExp(`/dictionaries/${dictionary.id}$`), () =>
        openDictionary(page, slug, dictionary.id),
      );
      await chooseMenuItem(
        page,
        button(
          page,
          uiText(dictionaryStatusMessages.changeStatus, {
            status: uiText(dictionaryStatusMessages.active),
          }),
        ),
        // A choice's name is its label and what it means.
        `${uiText(dictionaryStatusMessages.draft)} ${uiText(dictionaryStatusMessages.draftDescription)}`,
      );
      await waitForDictionary(organizationId, { status: "draft" });
      await expectEditorFlags(page, string, [PRODUCT, CONTROL]);

      // A draft can be prepared before anyone uses it.
      await openDictionary(page, slug, dictionary.id);
      await addDictionaryWord(page, "Quuxify");
      await vi.waitFor(async () => {
        expect(await readWords(organizationId, dictionary.name)).toEqual([
          "fr-FR Quuxify",
          `fr-FR ${PRODUCT}`,
        ]);
      }, SAVED);
      await button(page, uiText(dictionaryStatusMessages.activate)).click();
      await waitForDictionary(organizationId, { status: "active" });
      await expectEditorFlags(page, string, [CONTROL]);

      await openDictionary(page, slug, dictionary.id);
      await chooseMenuItem(page, moreActions(page), uiText(dictionaryDetailMessages.archive));
      await waitForDictionary(organizationId, { status: "archived" });
      await openDictionary(page, slug, dictionary.id);
      await page
        .getByText(uiText(dictionaryDetailMessages.archivedReadOnly))
        .waitFor({ state: "visible", ...UI_WAIT });
      for (const control of [
        page.getByLabel(uiText(dictionaryDetailMessages.wordLabel), { exact: true }),
        button(page, uiText(dictionaryDetailMessages.addMany)),
        button(page, uiText(dictionaryDetailMessages.importWords)),
        button(page, uiText(dictionaryWordsPanelMessages.removeWord, { word: PRODUCT })),
      ]) {
        expect(await control.count(), String(control)).toBe(0);
      }
      // A page that was open before, an agent or the desktop app can still send a change.
      const words = goSvcOrgUrl(auth, slug, "dictionaries", dictionary.id, "words");
      const before = await readDictionaries(organizationId);
      for (const [url, body] of [
        [words, { locale: "fr-FR", word: CONTROL }],
        [`${words}/import`, { locale: "fr-FR", content: CONTROL }],
      ] as const) {
        const refused = await callGoSvc(auth, "POST", url, body);
        expect(refused.status, refused.text).toBe(409);
        expect(JSON.parse(refused.text)).toMatchObject({ error: "dictionary_archived" });
      }
      expect(await readDictionaries(organizationId)).toEqual(before);
      expect(await scanForMisspellings(page, project)).toEqual([
        `${KEY} fr-FR ${CONTROL}`,
        `${KEY} fr-FR ${PRODUCT}`,
      ]);
      await expectEditorFlags(page, string, [PRODUCT, CONTROL]);

      await openDictionary(page, slug, dictionary.id);
      await button(page, uiText(dictionaryStatusMessages.restore)).click();
      await waitForDictionary(organizationId, { status: "active" });
      await page
        .getByLabel(uiText(dictionaryDetailMessages.wordLabel), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
      await expectEditorFlags(page, string, [CONTROL]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.remove > qa.dictionary.manage
  it(
    "says what deleting it changes, and archives it instead so it can be restored",
    async () => {
      const { page, project, slug, organizationId } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT },
      ]);
      const words = [
        { locale: "de-DE", word: "Krandova" },
        { locale: "fr-FR", word: "Quuxify" },
        { locale: "fr-FR", word: PRODUCT },
      ];
      const dictionary = await seedDictionary(organizationId, { words, projects: [project] });
      const {
        dialog,
        confirm: confirmDelete,
        cancel,
      } = deleteDialog(page, {
        title: uiText(dictionaryDeleteDialogMessages.title, { dictionaryName: dictionary.name }),
        confirm: uiText(dictionaryDeleteDialogMessages.confirm),
      });
      const openDelete = async () => {
        await chooseMenuItem(
          page,
          moreActions(page),
          uiText(dictionaryDetailMessages.deleteDictionary),
        );
        await dialog.waitFor({ state: "visible", ...UI_WAIT });
      };
      const says = (text: string) =>
        dialog.getByText(text).waitFor({ state: "visible", ...UI_WAIT });
      const archiveInstead = button(dialog, uiText(dictionaryDeleteDialogMessages.archiveInstead));
      const isDictionary = (url: URL) => url.pathname.endsWith(`/dictionaries/${dictionary.id}`);
      const deletes: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "DELETE") deletes.push(request.url());
      });

      await openDictionary(page, slug, dictionary.id);
      await openDelete();
      // The words of both languages, and the project that uses them.
      await says(
        uiText(dictionaryDeleteDialogMessages.deletes, {
          count: 3,
        }),
      );
      await says(
        uiText(dictionaryDeleteDialogMessages.flagsAgain, {
          projects: project.projectName,
          count: 3,
        }),
      );
      await cancel.click();
      await dialog.waitFor({ state: "hidden", ...UI_WAIT });
      await waitForDictionary(organizationId, { status: "active" });

      await openDelete();
      const brokenArchive = await failRequests(page, "PATCH", isDictionary);
      try {
        await archiveInstead.click();
        await vi.waitFor(() => expect(brokenArchive.failed()).toBe(1), UI_WAIT);
        // The dialog stays open to try again.
        await vi.waitFor(async () => expect(await archiveInstead.isEnabled()).toBe(true), UI_WAIT);
        await waitForDictionary(organizationId, { status: "active" });
        brokenArchive.recover();
        await archiveInstead.click();
        await dialog.waitFor({ state: "hidden", ...UI_WAIT });
      } finally {
        await brokenArchive.stop();
      }
      await waitForDictionary(organizationId, {
        status: "archived",
        projectIds: [project.projectId],
      });
      expect(await readWords(organizationId, dictionary.name)).toEqual(
        words.map(({ locale, word }) => `${locale} ${word}`),
      );
      expect(deletes).toEqual([]);

      // An archived dictionary changes nothing when it goes, and cannot be archived again.
      await openDelete();
      await says(
        uiText(dictionaryDeleteDialogMessages.notInUseInProjects, {
          projects: project.projectName,
        }),
      );
      expect(await archiveInstead.count()).toBe(0);
      await cancel.click();
      await dialog.waitFor({ state: "hidden", ...UI_WAIT });
      await button(page, uiText(dictionaryStatusMessages.restore)).click();
      await waitForDictionary(organizationId, { status: "active" });

      await openDelete();
      const brokenDelete = await failRequests(page, "DELETE", isDictionary);
      try {
        await confirmDelete.click();
        await vi.waitFor(() => expect(brokenDelete.failed()).toBe(1), UI_WAIT);
        await vi.waitFor(async () => expect(await confirmDelete.isEnabled()).toBe(true), UI_WAIT);
        await waitForDictionary(organizationId, { status: "active" });
        brokenDelete.recover();
        await confirmDelete.click();
        await waitForPathId(page, /\/dictionaries$/);
      } finally {
        await brokenDelete.stop();
      }
      expect(await readDictionaries(organizationId)).toEqual([]);

      // The same name, so the dialog has the same title.
      const unassigned = await seedDictionary(organizationId, { name: dictionary.name, words });
      await openDictionary(page, slug, unassigned.id);
      await openDelete();
      await says(uiText(dictionaryDeleteDialogMessages.noProjects));
      await archiveInstead.waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.many
  it(
    "shows which pasted words are new before it adds only those",
    async () => {
      const { page, project, slug, organizationId, string } = await provisionWorld([
        {
          key: KEY,
          sourceText: SOURCE_TEXT,
          text: `Ouvrez ${PRODUCT}, Quuxify, Kubrolo Welkora et ${CONTROL}.`,
        },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
      });
      await openDictionary(page, slug, dictionary.id);
      const dialog = await openAddMany(page);
      await dialog
        .getByLabel(uiText(dictionaryImportMessages.wordsLabel), { exact: true })
        .fill(`${PRODUCT.toLowerCase()}\nQuuxify, Kubrolo Welkora\nC++\n${TOO_LONG}\nquuxify`);
      const count = (message: keyof typeof dictionaryImportMessages, value: number) =>
        dialog
          .getByText(uiText(dictionaryImportMessages[message], { count: value }), { exact: true })
          .waitFor({ state: "visible", ...UI_WAIT });
      await count("newCount", 2);
      // The word the list has in another casing, and the one pasted twice.
      await count("alreadyCount", 2);
      await count("invalidCount", 2);
      for (const [line, word, reason] of [
        [3, "C++", dictionaryImportMessages.reasonInvalid],
        [4, TOO_LONG, dictionaryImportMessages.reasonTooLong],
      ] as const) {
        await skippedLine(dialog, line, word, uiText(reason)).waitFor({
          state: "visible",
          ...UI_WAIT,
        });
      }
      expect(await readWords(organizationId, dictionary.name)).toEqual([`fr-FR ${PRODUCT}`]);

      await button(dialog, uiText(dictionaryImportMessages.addCount, { count: 2 })).click();
      await dialog.waitFor({ state: "hidden", ...UI_WAIT });
      await waitForDictionary(organizationId, {
        words: [
          { locale: "fr-FR", word: "Kubrolo Welkora", matchCase: false, source: "manual" },
          { locale: "fr-FR", word: "Quuxify", matchCase: false, source: "manual" },
          { locale: "fr-FR", word: PRODUCT, matchCase: false, source: "manual" },
        ],
      });
      await expectEditorFlags(page, string, [CONTROL]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.many
  it(
    "keeps the pasted words when checking them fails, and checks the latest ones again",
    async () => {
      const { page, project, slug, organizationId } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
      });
      await openDictionary(page, slug, dictionary.id);
      const dialog = await openAddMany(page);
      const field = dialog.getByLabel(uiText(dictionaryImportMessages.wordsLabel), { exact: true });
      const failure = dialog
        .getByRole("alert")
        .filter({ hasText: uiText(dictionaryImportMessages.previewFailed) });
      const retry = button(failure, uiText(loadErrorMessages.retry));
      const addNothing = button(dialog, uiText(dictionaryImportMessages.addCount, { count: 0 }));

      const broken = await failRequests(page, "POST", (url) =>
        url.pathname.endsWith(`/dictionaries/${dictionary.id}/words/import`),
      );
      try {
        await field.fill("Quuxify");
        await failure.waitFor({ state: "visible", ...UI_WAIT });
        expect(await dialog.getByText(uiText(dictionaryImportMessages.checking)).count()).toBe(0);
        expect(await addNothing.isDisabled()).toBe(true);
        expect(await field.inputValue()).toBe("Quuxify");

        // New text is checked by itself, and fails as well.
        const failedBefore = broken.failed();
        await field.fill(`Quuxify\n${PRODUCT}\nBrimzo`);
        await vi.waitFor(() => expect(broken.failed()).toBeGreaterThan(failedBefore), UI_WAIT);
        await failure.waitFor({ state: "visible", ...UI_WAIT });
        expect(await addNothing.isDisabled()).toBe(true);

        broken.recover();
        await retry.click();
        const add = button(dialog, uiText(dictionaryImportMessages.addCount, { count: 2 }));
        await add.waitFor({ state: "visible", ...UI_WAIT });
        expect(await failure.count()).toBe(0);
        expect(await field.inputValue()).toBe(`Quuxify\n${PRODUCT}\nBrimzo`);
        await add.click();
        await dialog.waitFor({ state: "hidden", ...UI_WAIT });
      } finally {
        await broken.stop();
      }
      expect(await readWords(organizationId, dictionary.name)).toEqual([
        "fr-FR Brimzo",
        "fr-FR Quuxify",
        `fr-FR ${PRODUCT}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.file
  it(
    "imports a CSV by its locale column and a .dic file, and names the lines it skipped",
    async () => {
      const { page, project, slug, organizationId, string } = await provisionWorld([
        {
          key: KEY,
          sourceText: SOURCE_TEXT,
          text: `Ouvrez ${PRODUCT}, Quuxify, Brimzo, Welkora et ${CONTROL}.`,
        },
      ]);
      await seedTranslations(project, "de-DE", {
        [KEY]: { text: `Öffnen Sie Krandova und ${CONTROL}.`, status: "needs_review" },
      });
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
      });
      await openDictionary(page, slug, dictionary.id);

      let dialog = await openImport(page);
      const file = dialog.locator('input[type="file"]');
      await file.setInputFiles({
        name: "words.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7"),
      });
      await dialog
        .getByText(uiText(dictionaryImportMessages.unsupportedFile))
        .waitFor({ state: "visible", ...UI_WAIT });
      await file.setInputFiles(
        csvFile("names.csv", [
          "locale,word",
          "fr-FR,Quuxify",
          "de-DE,Krandova",
          'fr-FR,"C++, C#"',
          `fr-FR,${PRODUCT}`,
        ]),
      );
      await importIntoField(dialog)
        .filter({ hasText: uiText(dictionaryImportMessages.allLocales) })
        .waitFor({ state: "visible", ...UI_WAIT });
      const result = await importChosenFile(page, dialog, 2);
      for (const [line, word, reason] of [
        [4, "C++, C#", uiText(dictionaryImportMessages.reasonInvalid)],
        [5, PRODUCT, uiText(dictionaryImportMessages.reasonAlready, { locale: "fr-FR" })],
      ] as const) {
        await skippedLine(result, line, word, reason).waitFor({ state: "visible", ...UI_WAIT });
      }
      const skipped = await downloadWith(
        page,
        button(result, uiText(dictionaryImportMessages.downloadSkipped)),
      );
      expect(skipped.filename).toBe("names-skipped.csv");
      expect(String(skipped.body).trim().split("\n")).toEqual([
        uiText(dictionaryImportMessages.skippedCsvHeader),
        `4,fr-FR,"C++, C#","${uiText(dictionaryImportMessages.reasonInvalid)}"`,
        `5,fr-FR,${PRODUCT},${uiText(dictionaryImportMessages.reasonAlready, { locale: "fr-FR" })}`,
      ]);
      await button(result, uiText(dictionaryImportMessages.dismiss)).click();
      expect(await readWords(organizationId, dictionary.name)).toEqual([
        "de-DE Krandova",
        "fr-FR Quuxify",
        `fr-FR ${PRODUCT}`,
      ]);

      // A Hunspell file: the number of words first, then each with its flags and details.
      await chooseDictionaryLocale(page, "fr-FR");
      dialog = await openImport(page);
      await dialog.locator('input[type="file"]').setInputFiles({
        name: "team.dic",
        mimeType: "text/plain",
        buffer: Buffer.from("2\nWelkora/S.()\tpo:nom\nBrimzo\n"),
      });
      await importChosenFile(page, dialog, 2);
      expect(await readWords(organizationId, dictionary.name)).toEqual([
        "de-DE Krandova",
        "fr-FR Brimzo",
        "fr-FR Quuxify",
        "fr-FR Welkora",
        `fr-FR ${PRODUCT}`,
      ]);
      await expectEditorFlags(page, string, [CONTROL]);
      await expectEditorFlags(page, { ...string, locale: "de-DE" }, [CONTROL]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.file
  it(
    "says once that an import failed, and imports the same file when tried again",
    async () => {
      const { page, project, slug, organizationId } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
      });
      await openDictionary(page, slug, dictionary.id);
      const dialog = await openImport(page);
      const file = dialog.locator('input[type="file"]');
      const submit = button(dialog, uiText(dictionaryImportMessages.importWords));
      const good = csvFile("names.csv", [
        "locale,word",
        "fr-FR,Quuxify",
        "de-DE,Krandova",
        'fr-FR,"C++, C#"',
      ]);

      // A file that cannot be imported is explained in the dialog, and there is nothing to import.
      for (const [bad, message] of [
        [{ name: "words.pdf", content: "%PDF-1.7" }, "unsupportedFile"],
        [{ name: "empty.txt", content: "\n" }, "emptyFile"],
        [{ name: "large.txt", content: "mot\n".repeat(2_700_000) }, "fileTooLarge"],
      ] as const) {
        await file.setInputFiles(good);
        await submit.and(page.locator(":enabled")).waitFor({ state: "visible", ...UI_WAIT });
        await removeImportFile(dialog, "names.csv");
        await file.setInputFiles({
          name: bad.name,
          mimeType: "text/plain",
          buffer: Buffer.from(bad.content),
        });
        await dialog
          .getByRole("alert")
          .filter({ hasText: uiText(dictionaryImportMessages[message]) })
          .waitFor({ state: "visible", ...UI_WAIT });
        expect(await submit.isDisabled()).toBe(true);
        expect(await dialog.getByText("names.csv").count()).toBe(0);
      }

      await file.setInputFiles(good);
      const oneLocale = uiText(dictionaryImportMessages.localeOnly, { locale: "fr-FR" });
      await importIntoField(dialog).click();
      await page.getByRole("option").filter({ hasText: oneLocale }).click();
      const broken = await failRequests(page, "POST", (url) =>
        url.pathname.endsWith(`/dictionaries/${dictionary.id}/words/import`),
      );
      try {
        await submit.click();
        await dialog
          .getByRole("alert")
          // The notice shows it without its full stop.
          .filter({ hasText: uiText(dictionaryImportMessages.importFailed).replace(/\.$/, "") })
          .waitFor({ state: "visible", ...UI_WAIT });
        // The file and the choice stay for another try.
        expect(await submit.isEnabled()).toBe(true);
        expect(await importIntoField(dialog).textContent()).toContain(oneLocale);
        expect(await readWords(organizationId, dictionary.name)).toEqual([`fr-FR ${PRODUCT}`]);

        broken.recover();
        const result = await importChosenFile(page, dialog, 2);
        await skippedLine(
          result,
          4,
          "C++, C#",
          uiText(dictionaryImportMessages.reasonInvalid),
        ).waitFor({ state: "visible", ...UI_WAIT });
      } finally {
        await broken.stop();
      }
      // Both words went to the chosen language, not to the ones in the file.
      expect(await readWords(organizationId, dictionary.name)).toEqual([
        "fr-FR Krandova",
        "fr-FR Quuxify",
        `fr-FR ${PRODUCT}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.move
  it(
    "moves and deletes ticked words, undoes a delete, and its activity says who did what",
    async () => {
      const { page, identity, project, slug, organizationId, string } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT, text: `Ouvrez ${PRODUCT} et ${CONTROL}.` },
      ]);
      await seedTranslations(project, "de-DE", {
        [KEY]: { text: `Öffnen Sie ${PRODUCT} und ${CONTROL}.`, status: "needs_review" },
      });
      // Words can be ticked once a locale has more than 24 of them.
      const dictionary = await seedDictionary(organizationId, {
        words: [
          { locale: "de-DE", word: "Quuxify" },
          { locale: "fr-FR", word: "Quuxify" },
          { locale: "fr-FR", word: PRODUCT },
        ],
        projects: [project],
      });
      await fillDictionary(dictionary.id, "fr-FR", 25);
      await expectEditorFlags(page, { ...string, locale: "de-DE" }, [PRODUCT, CONTROL]);

      const lead = uniqueName("Lena");
      await signInMember(page, identity, "localization_manager", lead);
      await openDictionary(page, slug, dictionary.id);
      await tickWords(page, ["Quuxify", PRODUCT]);
      await chooseMenuItem(
        page,
        button(page, uiText(dictionaryWordsPanelMessages.moveToLocale)),
        languageOptionText("de-DE"),
      );
      for (const text of [
        uiText(dictionaryDetailMessages.wordsMoved, { count: 1, locale: "de-DE" }),
        uiText(dictionaryDetailMessages.wordsMovedSkipped, { count: 1 }),
      ]) {
        // Exact: the announcement for screen readers has both sentences in one.
        await page.getByText(text, { exact: true }).waitFor({ state: "visible", ...UI_WAIT });
      }
      const named = async () =>
        (await readWords(organizationId, dictionary.name)).filter((word) => !word.includes(" mot"));
      expect(await named()).toEqual(["de-DE Quuxify", `de-DE ${PRODUCT}`, "fr-FR Quuxify"]);

      const deleteTicked = () => button(page, uiText(dictionaryWordsPanelMessages.delete)).click();
      await tickWords(page, ["Quuxify"]);
      await deleteTicked();
      await vi.waitFor(
        async () => expect(await named()).toEqual(["de-DE Quuxify", `de-DE ${PRODUCT}`]),
        SAVED,
      );
      await button(page, uiText(doneMarkMessages.undo)).click();
      await vi.waitFor(
        async () =>
          expect(await named()).toEqual(["de-DE Quuxify", `de-DE ${PRODUCT}`, "fr-FR Quuxify"]),
        SAVED,
      );

      await waitForActivityEvents(organizationId, "dictionary_words_added", 1);
      await waitForActivityEvents(organizationId, "dictionary_words_removed", 1);
      await waitForActivityEvents(organizationId, "dictionary_words_moved", 1);
      await openDictionary(page, slug, dictionary.id);
      await chooseMenuItem(page, moreActions(page), uiText(dictionaryDetailMessages.activity));
      const activity = page.getByRole("dialog", { name: uiText(dictionaryActivityMessages.title) });
      const entries = activity.getByRole("listitem").getByRole("paragraph");
      await vi.waitFor(async () => {
        const texts = (await entries.allInnerTexts()).map((text) => text.replace(/\s+/g, " "));
        expect(texts.filter((text) => text.includes(fullName(lead)))).toEqual([
          `${fullName(lead)} added Quuxify to fr-FR`,
          `${fullName(lead)} removed Quuxify from fr-FR`,
          `${fullName(lead)} moved 1 word to de-DE`,
        ]);
      }, UI_WAIT);

      await expectEditorFlags(page, string, [PRODUCT, CONTROL]);
      await expectEditorFlags(page, { ...string, locale: "de-DE" }, [CONTROL]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.move
  it(
    "deletes more words at once than one request can take",
    async () => {
      const { page, project, slug, organizationId } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "de-DE", word: PRODUCT }],
        projects: [project],
      });
      await fillDictionary(dictionary.id, "fr-FR", 510);
      await openDictionary(page, slug, dictionary.id);
      const rows = page.getByRole("table").getByRole("row");
      // A heading row, and 50 words at a time.
      for (let shown = 50; shown < 510; shown = Math.min(shown + 50, 510)) {
        await vi.waitFor(async () => expect(await rows.count()).toBe(shown + 1), UI_WAIT);
        await page
          .getByRole("button", {
            name: uiPattern(dictionaryWordsPanelMessages.showMore),
          })
          .click();
      }
      await vi.waitFor(async () => expect(await rows.count()).toBe(511), UI_WAIT);
      await page
        .getByRole("checkbox", { name: uiText(dictionaryWordsPanelMessages.selectAll) })
        .click();
      await button(page, uiText(dictionaryWordsPanelMessages.delete)).click();
      // On the page: the announcement for screen readers has the same text.
      await page
        .getByTestId("page-dictionary")
        .getByText(uiText(dictionaryDetailMessages.wordsRemoved, { count: 510, locale: "fr-FR" }))
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(await readWords(organizationId, dictionary.name)).toEqual([`de-DE ${PRODUCT}`]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.move
  it(
    "tells words that failed to load from a locale without words, and loads them again",
    async () => {
      const { page, project, slug, organizationId } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "de-DE", word: "Krandova" }],
        projects: [project],
      });
      await fillDictionary(dictionary.id, "fr-FR", 60);
      const isWords = (url: URL) => url.pathname.endsWith(`/dictionaries/${dictionary.id}/words`);
      const loadError = (message: keyof typeof dictionaryWordsPanelMessages, locale: string) =>
        page
          .getByRole("alert")
          // The language is a flag, a code and a name for screen readers.
          .filter({ hasText: uiPattern(dictionaryWordsPanelMessages[message]) })
          .filter({ hasText: locale });
      const retry = (alert: Locator) => button(alert, uiText(loadErrorMessages.retry));
      const rows = page.getByRole("table").getByRole("row");
      const search = page.getByRole("searchbox", {
        name: uiText(dictionaryWordsPanelMessages.searchLabel),
      });

      let broken = await failRequests(page, "GET", isWords);
      try {
        await openDictionary(page, slug, dictionary.id);
        await loadError("loadFailed", "fr-FR").waitFor({ state: "visible", ...UI_WAIT });
        // The rest of the page works: a word typed now is still there after the retry.
        const field = page.getByLabel(uiText(dictionaryDetailMessages.wordLabel), { exact: true });
        await field.fill(PRODUCT);
        broken.recover();
        await retry(loadError("loadFailed", "fr-FR")).click();
        // A heading row and the first 50 words.
        await vi.waitFor(async () => expect(await rows.count()).toBe(51), UI_WAIT);
        expect(await field.inputValue()).toBe(PRODUCT);
        expect(await loadError("loadFailed", "fr-FR").count()).toBe(0);
      } finally {
        await broken.stop();
      }

      broken = await failRequests(page, "GET", isWords);
      try {
        await page
          .getByRole("button", { name: uiPattern(dictionaryWordsPanelMessages.showMore) })
          .click();
        await loadError("loadMoreFailed", "fr-FR").waitFor({ state: "visible", ...UI_WAIT });
        expect(await rows.count()).toBe(51);
        broken.recover();
        await retry(loadError("loadMoreFailed", "fr-FR")).click();
        await vi.waitFor(async () => expect(await rows.count()).toBe(61), UI_WAIT);
      } finally {
        await broken.stop();
      }

      broken = await failRequests(page, "GET", isWords);
      try {
        await search.fill("mot60");
        await loadError("loadFailed", "fr-FR").waitFor({ state: "visible", ...UI_WAIT });
        expect(
          await page
            .getByText(uiText(dictionaryWordsPanelMessages.noMatches, { query: "mot60" }))
            .count(),
        ).toBe(0);
        broken.recover();
        await retry(loadError("loadFailed", "fr-FR")).click();
        await button(page, "mot60").waitFor({ state: "visible", ...UI_WAIT });
        await vi.waitFor(async () => expect(await rows.count()).toBe(2), UI_WAIT);
        expect(await search.inputValue()).toBe("mot60");
      } finally {
        await broken.stop();
      }

      // Only a request that worked can say that nothing matches.
      await search.fill("Quuxify");
      await page
        .getByText(uiText(dictionaryWordsPanelMessages.noMatches, { query: "Quuxify" }))
        .waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.copy
  it(
    "makes a draft copy that changes on its own, and exports every language",
    async () => {
      const { page, project, slug, organizationId } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [
          { locale: "de-DE", word: "Krandova" },
          { locale: "fr-FR", word: PRODUCT, matchCase: true },
        ],
        projects: [project],
        sharedLocales: ["fr-FR"],
      });
      const [original] = await readDictionaries(organizationId);

      await openDictionary(page, slug, dictionary.id);
      await chooseMenuItem(page, moreActions(page), uiText(dictionaryDetailMessages.duplicate));
      const copyName = uiText(dictionaryDetailMessages.copyName, { name: dictionary.name });
      await page
        .getByRole("heading", { name: copyName, exact: true })
        .waitFor({ state: "visible", timeout: 60_000 });
      const copyId = await waitForPathId(page, /\/dictionaries\/[^/]+$/);
      expect(copyId).not.toBe(dictionary.id);
      expect(await readDictionaries(organizationId)).toEqual([
        original,
        { ...original, name: copyName, status: "draft", projectIds: [] },
      ]);

      await openDictionary(page, slug, copyId);
      await chooseDictionaryLocale(page, "fr-FR");
      await addDictionaryWord(page, "Quuxify");
      await vi.waitFor(async () => {
        expect(await readWords(organizationId, copyName)).toEqual([
          "de-DE Krandova",
          "fr-FR Quuxify",
          `fr-FR ${PRODUCT}`,
        ]);
      }, SAVED);
      expect((await readDictionaries(organizationId))[0]).toEqual(original);

      const exportAll = page.getByRole("menuitem", {
        name: uiText(dictionaryDetailMessages.exportAll),
      });
      await moreActions(page).click();
      const { filename, body } = await downloadWith(page, exportAll);
      expect(filename).toBe(`${copyName}.csv`);
      expect(String(body).trim().split("\n")).toEqual([
        "locale,word",
        "de-DE,Krandova",
        "fr-FR,Quuxify",
        `fr-FR,${PRODUCT}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary
  it(
    "says when its projects failed to load, and offers only projects that do not use it",
    async () => {
      const { page, identity, project, slug, organizationId } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT },
      ]);
      const other = await provisionNativeProjectFixture(identity, "Not assigned yet");
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
      });
      const failure = (message: "loadFailed" | "assignableLoadFailed") =>
        page
          .getByRole("alert")
          .filter({ hasText: uiText(dictionaryProjectsPanelMessages[message]) });
      const retry = (alert: Locator) => button(alert, uiText(loadErrorMessages.retry));
      const assign = button(page, uiText(dictionaryProjectsPanelMessages.assign));
      const remove = (name: string) =>
        button(page, uiText(dictionaryProjectsPanelMessages.remove, { name }));

      const brokenAssigned = await failRequests(page, "GET", (url) =>
        url.pathname.endsWith(`/dictionaries/${dictionary.id}/projects`),
      );
      try {
        await openDictionary(page, slug, dictionary.id);
        await failure("loadFailed").waitFor({ state: "visible", ...UI_WAIT });
        expect(await page.getByText(uiText(dictionaryProjectsPanelMessages.empty)).count()).toBe(0);
        expect(await assign.count()).toBe(0);
        // The words do not depend on the projects.
        await addDictionaryWord(page, "Quuxify");
        await button(page, "Quuxify").waitFor({ state: "visible", ...UI_WAIT });

        // Adding a word loads the projects again, which fails too.
        await failure("loadFailed").waitFor({ state: "visible", ...UI_WAIT });
        brokenAssigned.recover();
        await retry(failure("loadFailed")).click();
        await remove(project.projectName).waitFor({ state: "visible", ...UI_WAIT });
        expect(await failure("loadFailed").count()).toBe(0);
      } finally {
        await brokenAssigned.stop();
      }

      const brokenWorkspace = await failRequests(page, "GET", (url) =>
        /\/orgs\/[^/]+\/projects$/.test(url.pathname),
      );
      try {
        await openDictionary(page, slug, dictionary.id);
        await failure("assignableLoadFailed").waitFor({ state: "visible", ...UI_WAIT });
        await remove(project.projectName).waitFor({ state: "visible", ...UI_WAIT });
        expect(await assign.count()).toBe(0);
        brokenWorkspace.recover();
        await retry(failure("assignableLoadFailed")).click();
        await assign.waitFor({ state: "visible", ...UI_WAIT });
      } finally {
        await brokenWorkspace.stop();
      }

      await assign.click();
      await page
        .getByRole("option")
        .filter({ hasText: other.projectName })
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(await page.getByRole("option").filter({ hasText: project.projectName }).count()).toBe(
        0,
      );
      await page.keyboard.press("Escape");
      await assignDictionaryProject(page, other.projectName);
      await remove(other.projectName).waitFor({ state: "visible", ...UI_WAIT });
      await waitForDictionary(organizationId, {
        projectIds: expect.arrayContaining([project.projectId, other.projectId]),
      });

      await assign.click();
      await page
        .getByText(uiText(dictionaryProjectsPanelMessages.noOtherProjectsHelp))
        .waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.many
  it(
    "takes 20,000 words and says that it is full at the next one",
    async () => {
      const { page, project, slug, organizationId } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
      });
      await fillDictionary(dictionary.id, "fr-FR", MAX_WORDS - 2);
      await openDictionary(page, slug, dictionary.id);
      const dialog = await openAddMany(page);
      await dialog
        .getByLabel(uiText(dictionaryImportMessages.wordsLabel), { exact: true })
        .fill("Quuxify\nBrimzo");
      await skippedLine(dialog, 2, "Brimzo", uiText(dictionaryImportMessages.reasonLimit)).waitFor({
        state: "visible",
        ...UI_WAIT,
      });
      await button(dialog, uiText(dictionaryImportMessages.addCount, { count: 1 })).click();
      await dialog.waitFor({ state: "hidden", ...UI_WAIT });
      expect(await countDictionaryWords(dictionary.id)).toBe(MAX_WORDS);

      await addDictionaryWord(page, "Brimzo");
      // The reason comes from go-svc: the app has no message to import for it.
      await page
        .getByText("This dictionary is full. It can hold 20,000 words.")
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(await countDictionaryWords(dictionary.id)).toBe(MAX_WORDS);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("Adding a word from the editor's spelling warning", () => {
  useE2eBrowser();

  const otherText = "Close the product to finish.";

  // @journey qa.dictionary.editor
  it(
    "clears the warning on every string, and uses the dictionary with the higher priority",
    async () => {
      const { page, project, slug, organizationId, sourcePath, string } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT, text: `Ouvrez ${PRODUCT}, Quuxify et ${CONTROL}.` },
        { key: "product.close", sourceText: otherText, text: `Fermez ${PRODUCT} et ${CONTROL}.` },
      ]);
      const seed = (word: string) =>
        seedDictionary(organizationId, {
          words: [
            { locale: "fr-FR", word },
            { locale: "de-DE", word },
          ],
          projects: [project],
        });
      const first = await seed("Brimzo");
      const second = await seed("Krandova");

      await expectEditorFlags(page, string, [PRODUCT, "Quuxify", CONTROL]);
      let popover = await openAddToDictionary(page, PRODUCT);
      const choice = (name: string) => popover.getByRole("radio", { name: new RegExp(name) });
      expect(await choice(first.name).isChecked()).toBe(true);
      await addWordButton(popover).click();
      await page
        .getByText(
          uiText(spellcheckDictionaryContextMessages.addSuccess, {
            word: PRODUCT,
            dictionary: first.name,
          }),
        )
        .waitFor({ state: "visible", ...UI_WAIT });
      // Neither string was opened again or reloaded.
      await waitForFlaggedWords(page, ["Quuxify", CONTROL]);
      await openRow(editorRow(page, otherText));
      await waitForFlaggedWords(page, [CONTROL]);
      expect(await readWords(organizationId, first.name)).toEqual([
        "de-DE Brimzo",
        "fr-FR Brimzo",
        `fr-FR ${PRODUCT}`,
      ]);

      // The other dictionary, and each of its languages.
      await openRow(editorRow(page, SOURCE_TEXT));
      await waitForFlaggedWords(page, ["Quuxify", CONTROL]);
      popover = await openAddToDictionary(page, "Quuxify");
      await choice(second.name).click();
      await popover
        .getByRole("checkbox", { name: uiText(contentEditorAddToDictionaryMessages.allLocales) })
        .click();
      await addWordButton(popover).click();
      await waitForFlaggedWords(page, [CONTROL]);
      expect(await readWords(organizationId, second.name)).toEqual([
        "de-DE Krandova",
        "de-DE Quuxify",
        "fr-FR Krandova",
        "fr-FR Quuxify",
      ]);
      await openContentEditor(page, project, sourcePath);
      await openRow(editorRow(page, SOURCE_TEXT));
      await openEditorChecks(page);
      await waitForFlaggedWords(page, [CONTROL]);
      await openDictionary(page, slug, second.id);
      await button(page, "Quuxify").waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.editor
  it(
    "clears the warning of a word that someone else added in the meantime",
    async () => {
      const { page, project, organizationId, string } = await provisionWorld([
        {
          key: KEY,
          sourceText: SOURCE_TEXT,
          text: `Ouvrez ${PRODUCT} et ${CONTROL}.`,
        },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: "Brimzo" }],
        projects: [project],
      });
      await expectEditorFlags(page, string, [PRODUCT, CONTROL]);

      const popover = await openAddToDictionary(page, PRODUCT);
      await seedDictionaryWords(dictionary.id, [{ locale: "fr-FR", word: PRODUCT }]);
      // The reason is in the popover, which goes away together with the warning.
      const [refusal] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            new URL(response.url()).pathname.endsWith(`/dictionaries/${dictionary.id}/words`),
          UI_WAIT,
        ),
        addWordButton(popover).click(),
      ]);
      expect(refusal.status()).toBe(409);
      await waitForFlaggedWords(page, [CONTROL]);
      expect(await readWords(organizationId, dictionary.name)).toEqual([
        "fr-FR Brimzo",
        `fr-FR ${PRODUCT}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.editor > qa.dictionary.roles
  it(
    "is not offered to a translator, or in a project without a dictionary",
    async () => {
      const text = `Ouvrez ${PRODUCT} et ${CONTROL}.`;
      const { page, identity, project, organizationId, string } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT, text },
      ]);
      const other = await provisionNativeProjectFixture(identity, "No dictionary");
      const otherFile = await seedSourceFile(other, "locales/other.json", [
        { key: KEY, sourceText: SOURCE_TEXT, text },
      ]);
      await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: "Brimzo" }],
        projects: [project],
      });
      await expectEditorFlags(page, string, [PRODUCT, CONTROL]);
      await addToDictionaryButton(page, PRODUCT).waitFor({ state: "visible", ...UI_WAIT });

      await expectEditorFlags(
        page,
        { project: other, sourcePath: otherFile.sourcePath, sourceText: SOURCE_TEXT },
        [PRODUCT, CONTROL],
      );
      expect(await addToDictionaryButton(page, PRODUCT).count()).toBe(0);

      await signInMember(page, identity, "translator");
      await expectEditorFlags(page, string, [PRODUCT, CONTROL]);
      expect(await addToDictionaryButton(page, PRODUCT).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
