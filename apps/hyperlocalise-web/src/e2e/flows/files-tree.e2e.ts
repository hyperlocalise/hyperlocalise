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

import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { projectFilesTreeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-tree.messages";
import { contentEditorViewMenuMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";

import { getE2ePage, loginAsIdentity, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  chooseFilesPanelAction,
  editorRow,
  filesPanelRow,
  openContentEditor,
  openContentEditorWithAuth,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  saveDraft,
  seedSourceFile,
  seedTranslations,
  setDisplaySwitch,
  showFilesPanel,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { readFileStrings } from "../helpers/file-settings";
import {
  downloadApprovedTranslations,
  fileRow,
  fileRowStatus,
  openFilesPage,
  readFileHidden,
  readSourceFiles,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";

const HOME_STRINGS: SeededString[] = [
  { key: "home.hello", sourceText: "Hello", text: "Bonjour", status: "approved" },
];

type FileProgress = {
  sourcePath: string;
  translationProgress: number;
  approvalProgress: number;
  phrases: { total: number; translated: number; approved: number };
};

/** The progress go-svc reports for the project's files and languages, as the app asks for it. */
async function readProgress(
  page: Page,
  { base, headers }: { base: string; headers: Record<string, string> },
) {
  const files = await page.request.get(`${base}/file-progress?locale=${FRENCH}`, { headers });
  expect(files.status(), await files.text()).toBe(200);
  const locales = await page.request.get(`${base}/locale-progress`, { headers });
  expect(locales.status(), await locales.text()).toBe(200);
  return {
    files: ((await files.json()) as { files: FileProgress[] }).files,
    locales: ((await locales.json()) as { locales: unknown[] }).locales,
  };
}

/**
 * The progress a file should show, from its strings in the database: the share of the source words
 * that are translated and approved. Only for source texts of plain words, with no hidden string.
 */
async function readExpectedProgress(projectId: string, sourcePath: string) {
  const strings = Object.values(await readFileStrings(projectId, sourcePath, FRENCH));
  const words = (counted: typeof strings) =>
    counted.reduce((sum, { sourceText }) => sum + sourceText.split(" ").length, 0);
  const percent = (counted: typeof strings) =>
    Math.round((words(counted) / words(strings)) * 10_000) / 100;
  return {
    translated: percent(strings.filter(({ text, status }) => text && status !== "rejected")),
    approved: percent(strings.filter(({ status }) => status === "approved")),
    total: strings.length,
  };
}

/** Waits until a file's row says this below its name, and shows this progress in its tooltip. */
async function expectRowProgress(
  row: Locator,
  progress: { translated: number; approved: number; total: number },
  status: string,
) {
  await row
    .getByTitle(uiText(projectFilesTreeMessages.progressTitle, progress))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await fileRowStatus(row).innerText()).toContain(status);
}

/** Waits until a file's row is marked Hidden. */
async function expectMarkedHidden(row: Locator) {
  await row
    .getByText(uiText(projectFilesTreeMessages.hidden))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** The paths of the files a tree lists, in the order it lists them. */
async function listedFiles(tree: Page | Locator) {
  return tree
    .locator('[data-item-type="file"]:not([data-item-parked])')
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.sourcePath));
}

/** The message a tree shows when no file matches its search. */
function searchEmptyMessage(page: Page) {
  return page.getByText(uiText(projectFilesTreeMessages.searchEmpty), { exact: true });
}

describe("hiding files and finding them in the tree", () => {
  useE2eBrowser();

  // @journey files.hide
  it(
    "takes a file a manager hides out of a translator's way, and brings it back unchanged",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      // The least a person needs to be to hide a file.
      const manager = await loginWithRole(page, "localization_manager");
      const { project, file: home } = await provisionEditorFixture(manager, HOME_STRINGS);
      const seasonal = `seasonal-${randomUUID().slice(0, 8)}.json`;
      await uploadFileInBrowser(page, project, {
        name: seasonal,
        mimeType: "application/json",
        content: `${JSON.stringify({ title: "Winter sale", body: "Everything must go" })}\n`,
      });
      await vi.waitFor(async () => {
        const strings = await readFileStrings(project.projectId, seasonal);
        expect(Object.keys(strings).sort()).toEqual(["body", "title"]);
      }, BACKGROUND_WORK);
      await seedTranslations(project, FRENCH, {
        title: { text: "Soldes d'hiver", status: "approved" },
        body: { text: "Tout doit partir", status: "needs_review" },
      });
      const stringsBefore = await readFileStrings(project.projectId, seasonal);
      const translationsBefore = await readTranslations(project.projectId);

      const api = await openContentEditorWithAuth(page, project, home.sourcePath);
      const progressBefore = await readProgress(page, api);
      expect(progressBefore.files.map(({ sourcePath }) => sourcePath)).toContain(seasonal);
      await showFilesPanel(page, seasonal);
      await chooseFilesPanelAction(page, seasonal, projectFileTreeContextMenuMessages.hideFile);
      await vi.waitFor(async () => {
        expect(await readFileHidden(project.projectId, seasonal)).toBe(true);
      }, SAVED);
      expect(await readFileHidden(project.projectId, home.sourcePath)).toBe(false);
      // Hiding a file leaves its strings alone, so it still counts in progress.
      expect(await readFileStrings(project.projectId, seasonal)).toEqual(stringsBefore);
      expect(await readProgress(page, api)).toEqual(progressBefore);

      await openFilesPage(page, project, seasonal);
      await expectMarkedHidden(fileRow(page, seasonal));
      expect(await fileRow(page, home.sourcePath).innerText()).not.toContain(
        uiText(projectFilesTreeMessages.hidden),
      );
      // It can still be downloaded, with its translations.
      const download = await downloadApprovedTranslations(page, seasonal, FRENCH);
      expect(JSON.parse(download.content.toString("utf8"))).toMatchObject({
        title: "Soldes d'hiver",
      });

      const translator = await signInMember(page, manager, "translator");
      await openContentEditor(page, project, home.sourcePath);
      await showFilesPanel(page, home.sourcePath);
      // The panel dims and marks hidden files until View > Show hidden files is off.
      await expectMarkedHidden(filesPanelRow(page, seasonal));
      await setDisplaySwitch(page, contentEditorViewMenuMessages.showHiddenFiles, false);
      await filesPanelRow(page, seasonal).waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
      expect(await listedFiles(page)).toEqual([home.sourcePath]);

      await page.context().clearCookies();
      await loginAsIdentity(page, manager);
      await openContentEditor(page, project, home.sourcePath);
      await showFilesPanel(page, seasonal);
      await chooseFilesPanelAction(page, seasonal, projectFileTreeContextMenuMessages.showFile);
      await vi.waitFor(async () => {
        expect(await readFileHidden(project.projectId, seasonal)).toBe(false);
      }, SAVED);
      expect(await readFileStrings(project.projectId, seasonal)).toEqual(stringsBefore);
      expect(await readTranslations(project.projectId)).toEqual(translationsBefore);

      await page.context().clearCookies();
      await loginAsIdentity(page, translator.identity);
      await openContentEditor(page, project, home.sourcePath);
      await showFilesPanel(page, seasonal);
      expect(await filesPanelRow(page, seasonal).innerText()).not.toContain(
        uiText(projectFilesTreeMessages.hidden),
      );
      await filesPanelRow(page, seasonal).click();
      for (const [source, text] of [
        ["Winter sale", "Soldes d'hiver"],
        ["Everything must go", "Tout doit partir"],
      ] as const) {
        await editorRow(page, source)
          .filter({ hasText: text })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.tree
  it(
    "keeps files in their folders, which open and close, and finds a file by part of its name",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginWithRole(page, "admin");
      const { project, file } = await provisionEditorFixture(identity, HOME_STRINGS);
      // A folder with one file has no row: the file's own row names it.
      const folders: Record<string, string | null> = {
        "mobile/cart.json": null,
        "web/checkout/cart.json": "web/checkout/",
        "web/checkout/payment.json": "web/checkout/",
        "web/landing.json": "web/",
      };
      for (const sourcePath of Object.keys(folders)) {
        await seedSourceFile(project, sourcePath, []);
      }
      const allPaths = [...Object.keys(folders), file.sourcePath].sort();
      expect(
        (await readSourceFiles(project.projectId)).map((row) => row.sourcePath).sort(),
      ).toEqual(allPaths);

      await openFilesPage(page, project, "web/landing.json");
      expect((await listedFiles(page)).sort()).toEqual(allPaths);
      for (const [sourcePath, folder] of Object.entries(folders)) {
        const row = fileRow(page, sourcePath);
        expect((await row.getAttribute("data-item-parent-path")) || null).toBe(folder);
      }
      expect(await fileRowStatus(fileRow(page, "mobile/cart.json")).innerText()).toContain(
        "mobile",
      );

      // A closed folder takes only its own files with it.
      const checkout = fileRow(page, "web/checkout/");
      expect(await checkout.getAttribute("aria-expanded")).toBe("true");
      await checkout.click();
      await fileRow(page, "web/checkout/cart.json").waitFor({ state: "detached" });
      expect(await checkout.getAttribute("aria-expanded")).toBe("false");
      expect((await listedFiles(page)).sort()).toEqual(
        allPaths.filter((path) => !path.startsWith("web/checkout/")),
      );
      await checkout.click();
      await fileRow(page, "web/checkout/cart.json").waitFor({ state: "visible" });
      expect(await checkout.getAttribute("aria-expanded")).toBe("true");

      const expectSearchWorks = async (search: Locator) => {
        await search.fill("paym");
        await vi.waitFor(async () => {
          expect(await listedFiles(page)).toEqual(["web/checkout/payment.json"]);
        }, SAVED);
        expect(await searchEmptyMessage(page).count()).toBe(0);

        await search.fill("no-such-file");
        await searchEmptyMessage(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        for (const path of [...allPaths, "mobile/", "web/"]) {
          expect(await fileRow(page, path).isVisible(), path).toBe(false);
        }

        await search.fill("");
        await searchEmptyMessage(page).waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
        await vi.waitFor(async () => {
          expect((await listedFiles(page)).sort()).toEqual(allPaths);
        }, SAVED);
      };
      const searchLabel = uiText(projectFilesTreeMessages.searchFiles);
      await expectSearchWorks(page.getByLabel(searchLabel, { exact: true }));

      // The editor's files panel has a search box of its own.
      await openContentEditor(page, project, file.sourcePath);
      await showFilesPanel(page, file.sourcePath);
      await expectSearchWorks(page.getByRole("searchbox", { name: searchLabel, exact: true }));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.tree
  it(
    "tells two files with the same name apart, and hides the one chosen",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginWithRole(page, "admin");
      const { project, file } = await provisionEditorFixture(identity, HOME_STRINGS);
      await seedSourceFile(project, "mobile/messages.json", [
        { key: "mobile.title", sourceText: "Mobile title" },
      ]);
      await seedSourceFile(project, "web/messages.json", [
        { key: "web.title", sourceText: "Web title" },
      ]);

      await openContentEditor(page, project, file.sourcePath);
      await showFilesPanel(page, "web/messages.json");
      for (const folder of ["mobile/", "web/"]) {
        const row = filesPanelRow(page, `${folder}messages.json`);
        expect(await row.getAttribute("data-item-parent-path")).toBe(folder);
        await filesPanelRow(page, folder).waitFor({ state: "visible" });
      }

      await chooseFilesPanelAction(
        page,
        "web/messages.json",
        projectFileTreeContextMenuMessages.hideFile,
      );
      await vi.waitFor(async () => {
        expect(await readFileHidden(project.projectId, "web/messages.json")).toBe(true);
      }, SAVED);
      expect(await readFileHidden(project.projectId, "mobile/messages.json")).toBe(false);

      await openFilesPage(page, project, "web/messages.json");
      await expectMarkedHidden(fileRow(page, "web/messages.json"));
      expect(await fileRow(page, "mobile/messages.json").innerText()).not.toContain(
        uiText(projectFilesTreeMessages.hidden),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.tree.progress
  it(
    "shows how many strings of each file are left, and Approved only when nothing is",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginWithRole(page, "admin");
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "cart.open", sourceText: "Open the cart" },
        { key: "cart.title", sourceText: "Your cart", text: "Votre panier" },
        { key: "cart.terms", sourceText: "Terms apply" },
      ]);
      const done = await seedSourceFile(project, "locales/done.json", HOME_STRINGS);
      const almost = await seedSourceFile(project, "locales/almost.json", [
        { key: "a.one", sourceText: "First step", text: "Première étape", status: "approved" },
        { key: "a.two", sourceText: "Second step", text: "Deuxième étape", status: "approved" },
        { key: "a.three", sourceText: "Third step", text: "Troisième étape", status: "approved" },
        { key: "a.four", sourceText: "Last step" },
      ]);

      const left = (count: number) => uiText(projectFilesTreeMessages.stringsLeft, { count });
      const approved = uiText(projectFilesTreeMessages.approved);
      const expectProgress = async (
        sourcePath: string,
        progress: { translated: number; approved: number; total: number },
        status: string,
      ) => {
        // The figures by hand, the database and the row must all agree.
        expect(await readExpectedProgress(project.projectId, sourcePath)).toEqual(progress);
        await expectRowProgress(filesPanelRow(page, sourcePath), progress, status);
      };

      await openContentEditor(page, project, file.sourcePath);
      await showFilesPanel(page, file.sourcePath);
      // Two of the file's seven source words.
      await expectProgress(file.sourcePath, { translated: 28.57, approved: 0, total: 3 }, left(2));
      await expectProgress(done.sourcePath, { translated: 100, approved: 100, total: 1 }, approved);
      await expectProgress(almost.sourcePath, { translated: 75, approved: 75, total: 4 }, left(1));

      await saveDraft(page, editorRow(page, "Open the cart"), "Ouvrir le panier");
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toMatchObject({
          "cart.open": { text: "Ouvrir le panier", status: "draft" },
        });
      }, SAVED);
      await approveTranslation(editorRow(page, "Your cart"));
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toMatchObject({
          "cart.title": { text: "Votre panier", status: "approved" },
        });
      }, SAVED);

      // The panel reads progress again once a minute, so open the editor again instead.
      await openContentEditor(page, project, file.sourcePath);
      await showFilesPanel(page, file.sourcePath);
      await expectProgress(
        file.sourcePath,
        { translated: 71.43, approved: 28.57, total: 3 },
        left(1),
      );
      await expectProgress(almost.sourcePath, { translated: 75, approved: 75, total: 4 }, left(1));
    },
    TEST_TIMEOUT_MS,
  );
});
