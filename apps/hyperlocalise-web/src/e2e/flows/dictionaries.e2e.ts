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

import { describe, expect, it } from "vite-plus/test";

import { dictionariesPageViewMessages } from "@/packages/dictionaries/browsing-dictionaries/dictionaries-page-view.messages";
import { dictionaryDetailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-detail-page-content.messages";
import { dictionaryHeaderMessages } from "@/packages/dictionaries/editing-dictionaries/dictionary-header.messages";
import { dictionaryWordFormMessages } from "@/packages/dictionaries/adding-words/dictionary-word-form.messages";
import { dictionaryImportMessages } from "@/packages/dictionaries/adding-words/dictionary-import.messages";
import { dictionaryProjectsPanelMessages } from "@/packages/dictionaries/editing-dictionaries/dictionary-projects-panel.messages";
import { dictionaryVariantsPanelMessages } from "@/packages/dictionaries/editing-dictionaries/dictionary-variants-panel.messages";
import { dictionaryWordPopoverMessages } from "@/packages/dictionaries/editing-dictionaries/inspecting-words/dictionary-word-popover.messages";
import { dictionaryWordsPanelMessages } from "@/packages/dictionaries/editing-dictionaries/dictionary-words-panel.messages";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  provisionEditorFixture,
  seedSourceFile,
  seedTranslations,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  addDictionaryWord,
  assignDictionaryProject,
  chooseDictionaryLocale,
  dictionaryPath,
  expectEditorFlags,
  openDictionary,
  readDictionaries,
  scanForMisspellings,
  seedDictionary,
  waitForDictionary,
} from "../helpers/dictionary-fixture";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import { downloadWith } from "../helpers/glossary-interchange-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { chooseMenuItem, waitForPathId } from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
/**
 * Invented names that no spellcheck dictionary knows. `Vexqil` is never accepted: a string that
 * holds it always has a flagged word, so a check that never ran cannot pass for a clean one.
 */
const PRODUCT = "Zorblax";
const CONTROL = "Vexqil";
const SOURCE_TEXT = "Open the product to continue.";
const KEY = "product.open";

/** Signs in to a new workspace with a project whose file has these strings. */
async function provisionWorld(strings: readonly SeededString[], targetLocales = ["fr-FR"]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(identity, strings, { targetLocales });
  return {
    page,
    identity,
    project,
    slug: project.organizationSlug,
    organizationId: project.organizationId,
    string: { project, sourcePath: file.sourcePath, sourceText: SOURCE_TEXT },
  };
}

describe("Spellcheck dictionaries", () => {
  useE2eBrowser();

  // @journey qa.dictionary
  it(
    "stop a product name from being flagged, in the project and language that use it only",
    async () => {
      const text = `Ouvrez ${PRODUCT} et ${CONTROL}.`;
      const { page, identity, project, slug, organizationId, string } = await provisionWorld(
        [{ key: KEY, sourceText: SOURCE_TEXT, text }],
        ["fr-FR", "de-DE"],
      );
      await seedTranslations(project, "de-DE", {
        [KEY]: { text: `Öffnen Sie ${PRODUCT} und ${CONTROL}.`, status: "needs_review" },
      });
      const other = await provisionNativeProjectFixture(identity, "No dictionary");
      const otherFile = await seedSourceFile(other, "locales/other.json", [
        { key: KEY, sourceText: SOURCE_TEXT, text },
      ]);
      const german = [`${KEY} de-DE ${CONTROL}`, `${KEY} de-DE ${PRODUCT}`];

      expect(await scanForMisspellings(page, project)).toEqual([
        ...german,
        `${KEY} fr-FR ${CONTROL}`,
        `${KEY} fr-FR ${PRODUCT}`,
      ]);
      await expectEditorFlags(page, string, [PRODUCT, CONTROL]);

      const name = `Product names ${randomUUID().slice(0, 8)}`;
      await openPage(page, organizationPath(slug, "/dictionaries"), "page-dictionaries");
      const dialog = await openDialog(
        page,
        page.getByRole("button", { name: uiText(dictionariesPageViewMessages.createDictionary) }),
        uiText(dictionariesPageViewMessages.createDialogTitle),
      );
      await dialog
        .getByLabel(uiText(dictionariesPageViewMessages.nameLabel), { exact: true })
        .fill(name);
      await dialog
        .getByRole("button", { name: uiText(dictionariesPageViewMessages.createDictionary) })
        .click();
      await waitForPathId(page, /\/dictionaries\/[^/]+$/);
      await page.getByTestId("page-dictionary").waitFor({ state: "visible", timeout: 30_000 });
      await chooseDictionaryLocale(page, "fr-FR");
      await addDictionaryWord(page, PRODUCT);
      const words = [{ locale: "fr-FR", word: PRODUCT, matchCase: false, source: "manual" }];
      await waitForDictionary(organizationId, { name, words, projectIds: [] });
      await assignDictionaryProject(page, project.projectName);
      await waitForDictionary(organizationId, { name, words, projectIds: [project.projectId] });

      // The last scan still holds a finding for the word. The editor must not show it.
      await expectEditorFlags(page, string, [CONTROL]);
      expect(await scanForMisspellings(page, project)).toEqual([
        ...german,
        `${KEY} fr-FR ${CONTROL}`,
      ]);
      await expectEditorFlags(page, string, [CONTROL]);

      await expectEditorFlags(page, { ...string, locale: "de-DE" }, [PRODUCT, CONTROL]);
      await expectEditorFlags(
        page,
        { project: other, sourcePath: otherFile.sourcePath, sourceText: SOURCE_TEXT },
        [PRODUCT, CONTROL],
      );
      expect(await scanForMisspellings(page, other)).toEqual([
        `${KEY} fr-FR ${CONTROL}`,
        `${KEY} fr-FR ${PRODUCT}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.names
  it(
    "are not needed for names that the source text has too",
    async () => {
      const named = `Open ${PRODUCT} with Kubrolo now.`;
      const { page, project, string } = await provisionWorld([
        // One name as the source writes it, one in capitals, and a word the source does not have.
        { key: KEY, sourceText: named, text: `Ouvrez ${PRODUCT} avec KUBROLO et ${CONTROL}.` },
        // The same name, in a string whose source does not have it.
        {
          key: "product.other",
          sourceText: SOURCE_TEXT,
          text: `Ouvrez ${PRODUCT} et ${CONTROL}.`,
        },
      ]);

      await expectEditorFlags(page, { ...string, sourceText: named }, [CONTROL]);
      await expectEditorFlags(page, string, [PRODUCT, CONTROL]);
      expect(await scanForMisspellings(page, project)).toEqual([
        `${KEY} fr-FR ${CONTROL}`,
        `product.other fr-FR ${CONTROL}`,
        `product.other fr-FR ${PRODUCT}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.case
  it(
    "accept only the casing as written when Match case is on",
    async () => {
      const { page, project, slug, organizationId, string } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT, text: `Un iPhone ou un iphone avec ${CONTROL}.` },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: "iPhone" }],
        projects: [project],
      });
      await expectEditorFlags(page, string, [CONTROL]);

      await openDictionary(page, slug, dictionary.id);
      await page.getByRole("button", { name: "iPhone", exact: true }).click();
      await page
        .getByRole("switch", { name: uiText(dictionaryWordPopoverMessages.matchCase) })
        .click();
      await waitForDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: "iPhone", matchCase: true, source: "manual" }],
      });

      await expectEditorFlags(page, string, ["iphone", CONTROL]);
      expect(await scanForMisspellings(page, project)).toEqual([
        `${KEY} fr-FR ${CONTROL}`,
        `${KEY} fr-FR iphone`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.phrase
  it(
    "accept a phrase as a whole, and still flag its first word alone",
    async () => {
      const aloneText = "Close the product to finish.";
      const { page, project, slug, organizationId, string } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT, text: `Ouvrez ${PRODUCT} Kubrolo et ${CONTROL}.` },
        { key: "product.close", sourceText: aloneText, text: `Fermez ${PRODUCT} et ${CONTROL}.` },
      ]);
      // A seeded word of another name, so the phrase is added to a dictionary the project uses.
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: "Nuvoxa" }],
        projects: [project],
      });
      expect(await scanForMisspellings(page, project)).toEqual([
        `product.close fr-FR ${CONTROL}`,
        `product.close fr-FR ${PRODUCT}`,
        `${KEY} fr-FR Kubrolo`,
        `${KEY} fr-FR ${CONTROL}`,
        `${KEY} fr-FR ${PRODUCT}`,
      ]);
      await expectEditorFlags(page, string, [PRODUCT, "Kubrolo", CONTROL]);

      await openDictionary(page, slug, dictionary.id);
      await addDictionaryWord(page, `${PRODUCT} Kubrolo`);
      await waitForDictionary(organizationId, {
        words: [
          expect.objectContaining({ word: "Nuvoxa" }),
          { locale: "fr-FR", word: `${PRODUCT} Kubrolo`, matchCase: false, source: "manual" },
        ],
      });

      // The last scan still holds findings for both words of the phrase.
      await expectEditorFlags(page, string, [CONTROL]);
      await expectEditorFlags(page, { ...string, sourceText: aloneText }, [PRODUCT, CONTROL]);
      expect(await scanForMisspellings(page, project)).toEqual([
        `product.close fr-FR ${CONTROL}`,
        `product.close fr-FR ${PRODUCT}`,
        `${KEY} fr-FR ${CONTROL}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.long
  it(
    "leave the misspellings of every string of a long file flagged",
    async () => {
      const pairs = [
        ["Quuxify", "Welkora"],
        ["Brimzo", "Krandova"],
        ["Nuvoxa", "Kubrolo"],
        [PRODUCT, CONTROL],
      ] as const;
      const sourceTexts = ["Open", "Close", "Save", "Print"].map((verb) => `${verb} the product.`);
      const { page, project, organizationId, string } = await provisionWorld(
        pairs.map(([first, second], index) => ({
          key: `product.${index}`,
          sourceText: sourceTexts[index]!,
          text: `Ouvrez ${first} et ${second}.`,
        })),
      );
      await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
      });

      // The editor loads and checks these strings together.
      for (const [index, pair] of pairs.entries()) {
        await expectEditorFlags(
          page,
          { ...string, sourceText: sourceTexts[index]! },
          pair.filter((word) => word !== PRODUCT),
        );
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.variants
  it(
    "apply en-US words to en-AU and en-GB only while the variants share them",
    async () => {
      const variants = ["en-AU", "en-GB"];
      const { page, project, slug, organizationId, string } = await provisionWorld(
        [{ key: KEY, sourceText: SOURCE_TEXT }],
        variants,
      );
      for (const locale of variants) {
        await seedTranslations(project, locale, {
          [KEY]: { text: `Open ${PRODUCT} and ${CONTROL} now.`, status: "needs_review" },
        });
      }
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "en-US", word: PRODUCT }],
        projects: [project],
      });
      const share = page.getByRole("switch", {
        name: uiText(dictionaryVariantsPanelMessages.share, {
          base: "en-US",
          variants: "en-AU and en-GB",
        }),
      });
      const australian = { ...string, locale: "en-AU" };
      await expectEditorFlags(page, australian, [PRODUCT, CONTROL]);

      await openDictionary(page, slug, dictionary.id);
      await share.click();
      await waitForDictionary(organizationId, { sharedLocales: ["en-US"] });
      await expectEditorFlags(page, australian, [CONTROL]);
      expect(await scanForMisspellings(page, project)).toEqual([
        `${KEY} en-AU ${CONTROL}`,
        `${KEY} en-GB ${CONTROL}`,
      ]);

      await openDictionary(page, slug, dictionary.id);
      await share.click();
      await waitForDictionary(organizationId, { sharedLocales: [] });
      await expectEditorFlags(page, australian, [PRODUCT, CONTROL]);
      expect(await scanForMisspellings(page, project)).toEqual([
        `${KEY} en-AU ${CONTROL}`,
        `${KEY} en-AU ${PRODUCT}`,
        `${KEY} en-GB ${CONTROL}`,
        `${KEY} en-GB ${PRODUCT}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.file
  it(
    "import a text file without its duplicates, and export the same words",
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
      await expectEditorFlags(page, string, ["Quuxify", "Kubrolo", "Welkora", CONTROL]);

      await openDictionary(page, slug, dictionary.id);
      const dialog = await openDialog(
        page,
        page.getByRole("button", {
          name: uiText(dictionaryDetailMessages.importWords),
          exact: true,
        }),
        uiText(dictionaryImportMessages.importTitle),
      );
      // One word the dictionary has, and one listed twice, in another casing.
      await dialog.locator('input[type="file"]').setInputFiles({
        name: "brand-names.txt",
        mimeType: "text/plain",
        buffer: Buffer.from(`${PRODUCT}\nQuuxify\nquuxify\nKubrolo Welkora\n`),
      });
      await dialog
        .getByRole("button", { name: uiText(dictionaryImportMessages.importWords), exact: true })
        .click();
      await page
        .getByRole("status")
        .filter({ hasText: uiText(dictionaryImportMessages.resultTitle, { count: 2 }) })
        .filter({ hasText: uiText(dictionaryImportMessages.resultSkipped, { count: 2 }) })
        .waitFor({ state: "visible", timeout: 30_000 });
      await waitForDictionary(organizationId, {
        words: [
          { locale: "fr-FR", word: "Kubrolo Welkora", matchCase: false, source: "import" },
          { locale: "fr-FR", word: "Quuxify", matchCase: false, source: "import" },
          { locale: "fr-FR", word: PRODUCT, matchCase: false, source: "manual" },
        ],
      });

      const { filename, body } = await downloadWith(
        page,
        page.getByRole("button", {
          name: uiText(dictionaryDetailMessages.exportWords),
          exact: true,
        }),
      );
      expect(filename).toBe("fr-FR.txt");
      expect(String(body).trim().split(/\r?\n/).sort()).toEqual([
        "Kubrolo Welkora",
        "Quuxify",
        PRODUCT,
      ]);
      await expectEditorFlags(page, string, [CONTROL]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.remove
  it(
    "flag their words again once removed from the project or deleted",
    async () => {
      const { page, project, slug, organizationId, string } = await provisionWorld([
        {
          key: KEY,
          sourceText: SOURCE_TEXT,
          text: `Ouvrez ${PRODUCT}, Quuxify et ${CONTROL}.`,
        },
      ]);
      const removed = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
      });
      const deleted = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: "Quuxify" }],
        projects: [project],
      });
      // Read both once, so their words are cached before they change.
      expect(await scanForMisspellings(page, project)).toEqual([`${KEY} fr-FR ${CONTROL}`]);
      await expectEditorFlags(page, string, [CONTROL]);

      await openDictionary(page, slug, removed.id);
      await page
        .getByRole("button", {
          name: uiText(dictionaryProjectsPanelMessages.remove, { name: project.projectName }),
          exact: true,
        })
        .click();
      await page
        .getByRole("button", {
          name: uiText(dictionaryProjectsPanelMessages.undoRemove, { name: project.projectName }),
          exact: true,
        })
        .waitFor({ state: "visible", timeout: 30_000 });
      await expectEditorFlags(page, string, [PRODUCT, CONTROL]);

      await openDictionary(page, slug, deleted.id);
      await chooseMenuItem(
        page,
        page.getByRole("button", { name: uiText(dictionaryHeaderMessages.moreActions) }),
        uiText(dictionaryHeaderMessages.deleteDictionary),
      );
      await page
        .getByRole("alertdialog")
        .getByRole("button", {
          name: uiText(dictionaryHeaderMessages.deleteDictionary),
          exact: true,
        })
        .click();
      await waitForPathId(page, /\/dictionaries$/);
      await waitForDictionary(organizationId, { name: removed.name, projectIds: [] });
      await expectEditorFlags(page, string, [PRODUCT, "Quuxify", CONTROL]);
      expect(await scanForMisspellings(page, project)).toEqual([
        `${KEY} fr-FR Quuxify`,
        `${KEY} fr-FR ${CONTROL}`,
        `${KEY} fr-FR ${PRODUCT}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.dictionary.roles
  it(
    "cannot be created or changed by a translator, in the app or the API",
    async () => {
      const { page, identity, project, slug, organizationId, string } = await provisionWorld([
        { key: KEY, sourceText: SOURCE_TEXT, text: `Ouvrez ${PRODUCT} et ${CONTROL}.` },
      ]);
      const dictionary = await seedDictionary(organizationId, {
        words: [{ locale: "fr-FR", word: PRODUCT }],
        projects: [project],
        sharedLocales: ["fr-FR"],
      });
      const before = await readDictionaries(organizationId);
      expect(before).toHaveLength(1);
      await signInMember(page, identity, "translator");

      await openPage(page, organizationPath(slug, "/dictionaries"), "page-dictionaries");
      await page.getByText(dictionary.name).first().waitFor({ timeout: 30_000 });
      const create = page.getByRole("button", {
        name: uiText(dictionariesPageViewMessages.createDictionary),
      });
      expect(await create.count()).toBe(0);

      const auth = await captureGoSvcAuth(page, new RegExp(`/dictionaries/${dictionary.id}$`), () =>
        openPage(page, dictionaryPath(slug, dictionary.id), "page-dictionary"),
      );
      await dismissUpdateAnnouncer(page, 1_000);
      await waitForSettledPage(page);
      const word = page.getByRole("button", { name: PRODUCT, exact: true });
      await word.waitFor({ state: "visible", timeout: 30_000 });
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      for (const control of [
        page.getByLabel(uiText(dictionaryWordFormMessages.wordLabel), { exact: true }),
        button(uiText(dictionaryWordFormMessages.addWord)),
        button(uiText(dictionaryDetailMessages.addMany)),
        button(uiText(dictionaryDetailMessages.importWords)),
        button(uiText(dictionaryWordsPanelMessages.removeWord, { word: PRODUCT })),
        button(uiText(dictionaryProjectsPanelMessages.assign)),
        button(uiText(dictionaryProjectsPanelMessages.remove, { name: project.projectName })),
      ]) {
        expect(await control.count(), String(control)).toBe(0);
      }
      const share = page.getByRole("switch", {
        name: uiText(dictionaryVariantsPanelMessages.shareWithoutVariants, { base: "fr-FR" }),
      });
      expect(await share.isDisabled()).toBe(true);
      await word.click();
      const matchCase = page.getByRole("switch", {
        name: uiText(dictionaryWordPopoverMessages.matchCase),
      });
      await matchCase.waitFor({ state: "visible", timeout: 30_000 });
      expect(await matchCase.isDisabled()).toBe(true);

      const dictionaryUrl = (...segments: string[]) =>
        goSvcOrgUrl(auth, slug, "dictionaries", dictionary.id, ...segments);
      const projectUrl = (...segments: string[]) =>
        goSvcOrgUrl(auth, slug, "projects", project.projectId, "dictionaries", ...segments);
      const read = await callGoSvc(auth, "GET", dictionaryUrl("words"));
      expect(read.status).toBe(200);
      const wordId = (JSON.parse(read.text) as { words: Array<{ id: string }> }).words[0]!.id;
      const newWord = { locale: "fr-FR", word: CONTROL };
      for (const [method, url, body] of [
        ["POST", goSvcOrgUrl(auth, slug, "dictionaries"), { name: "Translator's own" }],
        ["PATCH", dictionaryUrl(), { name: "Renamed" }],
        ["DELETE", dictionaryUrl(), undefined],
        ["POST", dictionaryUrl("duplicate"), {}],
        ["POST", dictionaryUrl("words"), newWord],
        ["PATCH", dictionaryUrl("words", wordId), { matchCase: true }],
        ["DELETE", dictionaryUrl("words", wordId), undefined],
        ["POST", dictionaryUrl("words", "import"), { locale: "fr-FR", content: CONTROL }],
        ["POST", dictionaryUrl("words", "bulk"), { action: "delete", wordIds: [wordId] }],
        ["POST", dictionaryUrl("projects"), { projectId: project.projectId }],
        ["DELETE", dictionaryUrl("projects", project.projectId), undefined],
        ["POST", projectUrl(), { dictionaryId: dictionary.id }],
        ["DELETE", projectUrl(dictionary.id), undefined],
      ] as const) {
        const response = await callGoSvc(auth, method, url, body);
        expect(response.status, `${method} ${url}: ${response.text}`).toBe(403);
        // The role is refused, not the address the call comes from.
        expect(JSON.parse(response.text)).toEqual({
          error: "forbidden",
          message: "Insufficient permissions",
        });
      }

      expect(await readDictionaries(organizationId)).toEqual(before);
      await page.context().clearCookies();
      await loginAsIdentity(page, identity);
      await expectEditorFlags(page, string, [CONTROL]);
    },
    TEST_TIMEOUT_MS,
  );
});
