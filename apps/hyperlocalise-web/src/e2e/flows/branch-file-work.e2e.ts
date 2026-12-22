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
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { createJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog.messages";
import { projectOverviewHeaderMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-header.messages";
import { projectOverviewLanguagesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-languages.messages";
import { importTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/import-translations-dialog.messages";
import { projectFileDeleteDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-delete-dialog.messages";
import { projectFileMoveDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-move-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { projectFilesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { contentEditorPageHeaderMessages } from "@/components/content-editor/page/content-editor-page-header.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openDialog,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  forgetEditorTips,
  openContentEditor,
  saveDraft,
  SAVED,
  seedTranslations,
  skipEditorIntroduction,
} from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { createBranch, readBranchStrings, type BranchStrings } from "../helpers/project-branches";
import {
  chooseFileAction,
  chooseFilesBranch,
  downloadApprovedTranslations,
  fileRow,
  gotoFilesPage,
  openFilesPage,
  pickUploadFile,
  readBranchFilePaths,
  translateFileInBrowser,
  uploadFileInBrowser,
  uploadPickedFile,
  waitForFilesBranch,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

/** Uploads, imports and AI jobs each wait for background work. */
const TEST_TIMEOUT_MS = 420_000;
const PAGE_TIMEOUT_MS = 60_000;
const MAIN = "main";
const BRANCH = "release-checkout";
const TARGET_LOCALE = "fr-FR";
const SOURCE_PATH = "checkout.json";

/** What `main` holds when the branch is made, and must still hold after all work on the branch. */
const BASE = {
  title: { sourceText: "Your basket", text: "Votre panier", status: "approved" },
  pay: { sourceText: "Pay now", text: null, status: null },
  help: { sourceText: "Need a hand?", text: null, status: null },
} as const satisfies BranchStrings;

const jsonFile = (name: string, entries: Record<string, string>) => ({
  name,
  mimeType: "application/json",
  content: `${JSON.stringify(entries, null, 2)}\n`,
});

const sourceTexts = (strings: BranchStrings) =>
  Object.fromEntries(Object.entries(strings).map(([key, { sourceText }]) => [key, sourceText]));

/** The strings after an AI job: the mock puts the language in front of what had no translation. */
const translatedByAi = (strings: BranchStrings): BranchStrings =>
  Object.fromEntries(
    Object.entries(strings).map(([key, string]) => [
      key,
      string.text === null
        ? {
            ...string,
            text: `[${TARGET_LOCALE}] ${string.sourceText}`,
            status: "needs_review",
          }
        : string,
    ]),
  );

/** Signs in to a project with one file, the same on `main` and on a new version branch. */
async function openProjectWithBranch() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Branch file work E2E");
  await uploadFileInBrowser(page, project, jsonFile(SOURCE_PATH, sourceTexts(BASE)));
  await waitForBranchStrings(project, MAIN, {
    ...BASE,
    title: { ...BASE.title, text: null, status: null },
  });
  await seedTranslations(project, TARGET_LOCALE, { title: BASE.title });
  await createBranch(page, project, BRANCH);
  expect(await readBranchStrings(project.projectId, BRANCH)).toEqual(BASE);
  await expectMainUnchanged(project);
  return { page, project };
}

async function expectMainUnchanged({ projectId }: NativeProjectFixture) {
  expect(await readBranchStrings(projectId, MAIN)).toEqual(BASE);
  expect(await readBranchFilePaths(projectId, MAIN)).toEqual([SOURCE_PATH]);
}

async function waitForBranchStrings(
  { projectId }: NativeProjectFixture,
  branch: string,
  strings: BranchStrings,
  timing = BACKGROUND_WORK,
) {
  await vi.waitFor(async () => {
    expect(await readBranchStrings(projectId, branch)).toEqual(strings);
  }, timing);
}

/** Every job of the project, with the branch each was made for. */
async function readJobBranches(projectId: string) {
  const jobs = await db
    .select({ status: schema.jobs.status, inputPayload: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId));
  return jobs.map(({ status, inputPayload }) => ({
    status,
    branch: (inputPayload as { branch?: string }).branch,
  }));
}

/** Imports a French file from the file's menu on the open Files page and waits for the result. */
async function importTranslations(page: Page, entries: Record<string, string>) {
  await chooseFileAction(page, SOURCE_PATH, projectFileTreeContextMenuMessages.importTranslations);
  const dialog = page.getByRole("dialog", { name: uiText(importTranslationsDialogMessages.title) });
  const file = jsonFile(`${TARGET_LOCALE}.json`, entries);
  await dialog.locator('input[type="file"]').setInputFiles({
    name: file.name,
    mimeType: file.mimeType,
    buffer: Buffer.from(file.content),
  });
  await dialog
    .getByRole("button", {
      name: uiText(importTranslationsDialogMessages.importFiles, { count: 1 }),
    })
    .click();
  await page
    .getByRole("dialog", { name: uiText(importTranslationsDialogMessages.resultsTitleDone) })
    .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
}

/** Opens the project overview, which starts on `main`, and shows this branch. */
async function openOverview(page: Page, project: NativeProjectFixture, branch: string) {
  await page.goto(
    e2eUrl(organizationPath(project.organizationSlug, `/projects/${project.projectId}`)),
    { waitUntil: "domcontentloaded", timeout: PAGE_TIMEOUT_MS },
  );
  const switcher = (name: string) =>
    page.getByRole("button", {
      name: uiText(projectOverviewHeaderMessages.switchBranchLabel, { branch: name }),
      exact: true,
    });
  await switcher(MAIN).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  // The switcher does not open before the page hydrates.
  await waitForSettledPage(page);
  if (branch !== MAIN) {
    await switcher(MAIN).click();
    await page.getByRole("listitem").getByRole("button").filter({ hasText: branch }).click();
    await switcher(branch).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
    await waitForSettledPage(page);
  }
}

/** The percentage of French words the open overview shows as translated. */
async function readOverviewProgress(page: Page) {
  const progress = await page
    .getByRole("progressbar", { name: uiPattern(projectOverviewLanguagesMessages.progressLabel) })
    .first()
    .getAttribute("aria-valuenow", { timeout: PAGE_TIMEOUT_MS });
  return Number(progress);
}

/** Opens the overview on a branch and waits until it shows this percentage as translated. */
async function expectOverviewProgress(
  page: Page,
  project: NativeProjectFixture,
  branch: string,
  percent: number,
) {
  await openOverview(page, project, branch);
  // Right after a switch the page can still show the branch before it.
  await vi.waitFor(async () => {
    expect(await readOverviewProgress(page)).toBe(percent);
  }, SAVED);
}

describe("everyday file work on a version branch", () => {
  useE2eBrowser();

  it(
    "uploads a new version and translates it with AI on the branch only",
    async () => {
      const { page, project } = await openProjectWithBranch();
      const uploaded: BranchStrings = {
        ...BASE,
        pay: { ...BASE.pay, sourceText: "Pay for the order" },
        promo: { sourceText: "Add a code", text: null, status: null },
      };

      await openFilesPage(page, project, SOURCE_PATH);
      await chooseFilesBranch(page, BRANCH);
      await waitForSettledPage(page);
      await pickUploadFile(page, jsonFile(SOURCE_PATH, sourceTexts(uploaded)));
      await uploadPickedFile(page, SOURCE_PATH);
      await waitForBranchStrings(project, BRANCH, uploaded);
      await expectMainUnchanged(project);

      await translateFileInBrowser(page, project, SOURCE_PATH, BRANCH);
      await waitForBranchStrings(project, BRANCH, translatedByAi(uploaded));
      await expectMainUnchanged(project);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "imports, edits, approves and downloads translations of the branch only",
    async () => {
      const { page, project } = await openProjectWithBranch();
      const imported: BranchStrings = {
        ...BASE,
        pay: { ...BASE.pay, text: "Payer", status: "needs_review" },
        help: { ...BASE.help, text: "Besoin d'aide ?", status: "needs_review" },
      };

      await openFilesPage(page, project, SOURCE_PATH, BRANCH);
      await importTranslations(page, {
        title: BASE.title.text,
        pay: "Payer",
        help: "Besoin d'aide ?",
      });
      await waitForBranchStrings(project, BRANCH, imported);
      await expectMainUnchanged(project);

      await openContentEditor(page, project, SOURCE_PATH, BRANCH);
      const row = editorRow(page, BASE.pay.sourceText);
      const edited = { ...imported.pay!, text: "Régler la commande" };
      await saveDraft(page, row, edited.text);
      await waitForBranchStrings(
        project,
        BRANCH,
        { ...imported, pay: { ...edited, status: "draft" } },
        SAVED,
      );
      await expectMainUnchanged(project);
      await approveTranslation(row);
      await waitForBranchStrings(
        project,
        BRANCH,
        { ...imported, pay: { ...edited, status: "approved" } },
        SAVED,
      );
      await expectMainUnchanged(project);

      const downloadFrom = async (branch?: string) => {
        await openFilesPage(page, project, SOURCE_PATH, branch);
        const { content } = await downloadApprovedTranslations(page, SOURCE_PATH, TARGET_LOCALE);
        return JSON.parse(content.toString("utf8"));
      };
      // What is not approved falls back to the source text.
      expect(await downloadFrom(BRANCH)).toEqual({
        title: BASE.title.text,
        pay: edited.text,
        help: BASE.help.sourceText,
      });
      expect(await downloadFrom()).toEqual({ ...sourceTexts(BASE), title: BASE.title.text });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "moves, translates and deletes the branch's file, and leaves main's file in place",
    async () => {
      const { page, project } = await openProjectWithBranch();
      const { projectId } = project;
      const movedPath = "app/checkout.json";

      await openFilesPage(page, project, SOURCE_PATH, BRANCH);
      await chooseFileAction(page, SOURCE_PATH, projectFileTreeContextMenuMessages.moveFile);
      const moveDialog = page.getByRole("dialog", {
        name: uiPattern(projectFileMoveDialogMessages.title),
      });
      await moveDialog.getByLabel(uiText(projectFileMoveDialogMessages.pathLabel)).fill(movedPath);
      await moveDialog
        .getByRole("button", { name: uiText(projectFileMoveDialogMessages.confirm) })
        .click();
      await moveDialog.waitFor({ state: "hidden", timeout: 30_000 });
      await fileRow(page, movedPath).waitFor({ state: "visible", timeout: 30_000 });
      expect(await readBranchFilePaths(projectId, BRANCH)).toEqual([movedPath]);
      expect(await readBranchStrings(projectId, BRANCH)).toEqual(BASE);
      await expectMainUnchanged(project);

      // Both branches still share the uploaded bytes, so the job must go by the branch's path.
      await translateFileInBrowser(page, project, movedPath, BRANCH);
      await waitForBranchStrings(project, BRANCH, translatedByAi(BASE));
      await expectMainUnchanged(project);

      await openFilesPage(page, project, movedPath, BRANCH);
      await chooseFileAction(page, movedPath, projectFileTreeContextMenuMessages.deleteFile);
      const confirm = page.getByRole("alertdialog");
      await confirm
        .getByRole("button", { name: uiText(projectFileDeleteDialogMessages.confirm) })
        .click();
      await confirm.waitFor({ state: "hidden", timeout: 30_000 });
      await fileRow(page, movedPath).waitFor({ state: "hidden", timeout: 30_000 });
      expect(await readBranchFilePaths(projectId, BRANCH)).toEqual([]);
      expect(await readBranchStrings(projectId, BRANCH)).toEqual({});
      await expectMainUnchanged(project);
      await openFilesPage(page, project, SOURCE_PATH);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "stays on the branch after a reload and a visit to the editor, and keeps its new file off main",
    async () => {
      const { page, project } = await openProjectWithBranch();
      const branchOnlyPath = "promo.json";

      await openFilesPage(page, project, SOURCE_PATH);
      await chooseFilesBranch(page, BRANCH);
      await waitForSettledPage(page);
      await pickUploadFile(page, jsonFile(branchOnlyPath, { promo: "Add a code" }));
      await uploadPickedFile(page, branchOnlyPath);
      expect(await readBranchFilePaths(project.projectId, BRANCH)).toEqual([
        SOURCE_PATH,
        branchOnlyPath,
      ]);

      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForFilesBranch(page, BRANCH);
      await fileRow(page, branchOnlyPath).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      await waitForSettledPage(page);

      // The browser and the account remember a closed introduction, so this is a first visit again.
      await page.evaluate(() => localStorage.clear());
      await forgetEditorTips(project.organizationId);
      await chooseFileAction(page, SOURCE_PATH, projectFileTreeContextMenuMessages.openEditor);
      await page.waitForURL(
        (url) =>
          url.pathname.endsWith("/content-editor") && url.searchParams.get("branch") === BRANCH,
        { timeout: PAGE_TIMEOUT_MS },
      );
      await skipEditorIntroduction(page);
      await page
        .getByRole("link", {
          name: uiText(contentEditorPageHeaderMessages.backToFilesLabel),
          exact: true,
        })
        .click();
      await waitForFilesBranch(page, BRANCH);
      await fileRow(page, branchOnlyPath).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });

      await openFilesPage(page, project, SOURCE_PATH);
      expect(await fileRow(page, branchOnlyPath).count()).toBe(0);
      await expectMainUnchanged(project);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "creates a job for the branch the overview shows, and shows each branch's own progress",
    async () => {
      const { page, project } = await openProjectWithBranch();
      await openOverview(page, project, MAIN);
      const progressBefore = await readOverviewProgress(page);
      expect(progressBefore).toBeLessThan(100);

      await openOverview(page, project, BRANCH);
      const dialog = await openDialog(
        page,
        page.getByRole("button", {
          name: uiText(projectOverviewHeaderMessages.createJob),
          exact: true,
        }),
        uiText(createJobDialogMessages.title),
      );
      await dialog
        .getByRole("checkbox", { name: SOURCE_PATH, exact: true })
        .check({ timeout: 30_000 });
      await dialog
        .getByRole("textbox", { name: uiText(createJobDialogMessages.titleLabel), exact: true })
        .fill("Release checkout");
      await dialog
        .getByRole("button", { name: uiText(createJobDialogMessages.submit), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });

      await waitForBranchStrings(project, BRANCH, translatedByAi(BASE));
      await vi.waitFor(async () => {
        expect(await readJobBranches(project.projectId)).toEqual([
          { status: "succeeded", branch: BRANCH },
        ]);
      }, BACKGROUND_WORK);
      await expectMainUnchanged(project);

      await expectOverviewProgress(page, project, BRANCH, 100);
      await expectOverviewProgress(page, project, MAIN, progressBefore);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "says a branch does not exist, offers no upload there, and leads back to main",
    async () => {
      const { page, project } = await openProjectWithBranch();
      const missing = "no-such-branch";

      await gotoFilesPage(page, project, missing);
      await page
        .getByText(uiText(projectFilesPageContentMessages.branchNotFoundTitle), { exact: true })
        .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      await page
        .getByText(
          uiText(projectFilesPageContentMessages.branchNotFoundDescription, { branch: missing }),
        )
        .waitFor({ state: "visible" });
      for (const action of [
        projectFilesPageContentMessages.addFiles,
        projectFilesPageContentMessages.importTranslations,
      ]) {
        expect(await page.getByRole("button", { name: uiText(action), exact: true }).count()).toBe(
          0,
        );
      }
      expect(await page.locator('input[type="file"]').count()).toBe(0);
      await waitForSettledPage(page);

      await page
        .getByRole("button", {
          name: uiText(projectFilesPageContentMessages.viewDefaultBranch, { branch: MAIN }),
          exact: true,
        })
        .click();
      await waitForFilesBranch(page, MAIN);
      await fileRow(page, SOURCE_PATH).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      expect(await readBranchFilePaths(project.projectId, missing)).toEqual([]);
      await expectMainUnchanged(project);
    },
    TEST_TIMEOUT_MS,
  );
});
