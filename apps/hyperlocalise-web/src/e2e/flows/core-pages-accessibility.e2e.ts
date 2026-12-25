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
 * HL-1940: Files, the editor, My jobs, a job's page and QA with a keyboard, a screen reader, a
 * phone, the dark theme, German, right-to-left text and reduced motion.
 *
 * The Releases page has the same tests in `releases-accessibility.e2e.ts`.
 */
import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { createTranslationJobDialogMessages as translateMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/create-translation-job-dialog.messages";
import { downloadTranslationsDialogMessages as downloadMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/download-translations-dialog.messages";
import { importTranslationsDialogMessages as importMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/import-translations-dialog.messages";
import { projectFileTreeContextMenuMessages as menuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { projectFilesPageContentMessages as filesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { nativeJobDetailContentMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobStatusDialogsMessages } from "@/packages/jobs/completing-jobs/job-status-dialogs.messages";
import { qaSettingsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/_components/qa-project-settings-dialog.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { projectCapturesSectionMessages as captureMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/screenshots/_components/project-captures-section.messages";
import { contentEditorSyncStatusMessages } from "@/components/content-editor/sync-status/content-editor-sync-status.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorLayoutOnboardingMessages } from "@/components/content-editor/workspace/content-editor-layout-onboarding.messages";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_APP_LOCALE, type AppLocale } from "@/lib/app-i18n/locales";
import { onboardingMessages } from "@/packages/workspace/onboarding/onboarding.messages";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import {
  DESKTOP,
  LONG_TEXT,
  LONG_WORD,
  PHONE,
  expectDialogReturnsFocus,
  expectFocusReturns,
  expectNoSidewaysScroll,
  expectReachable,
  faintTexts,
  hasFocusInside,
  isFocused,
  recordAnnouncements,
  tabTo,
  textContrast,
} from "../helpers/accessibility";
import {
  SAVED,
  contentEditorUrl,
  editorRow,
  isSaveUrl,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  rowTextBox,
  seedSourceFile,
  seedStringsTask,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { jobPath, openJobPage } from "../helpers/job-page-fixture";
import { previewBundle } from "../helpers/preview-bundle";
import {
  addFilesButton,
  fileMenuItem,
  fileRow,
  filesPageUrl,
  openFilesPage,
  pickUploadFiles,
  readPlaywrightDownload,
  readVersions,
  uploadButton,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { openProjectQa, seedScannedFindings } from "../helpers/qa-findings-fixture";
import { setAppearance } from "../helpers/releases-fixture";
import { openScreenshotsPage } from "../helpers/screenshot-fixture";
import { propertyField } from "../helpers/property-menu";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT = 240_000;
const UI_TIMEOUT = 30_000;
/** A phone on its side, and also what is left of a 1280 by 720 window at a zoom of 200%. */
const ZOOMED = { width: 640, height: 360 };
const TASK = "Checkout task";
const CART = { key: "cart", sourceText: "Your cart", text: "Votre panier" } as const;
const PAY = { key: "pay", sourceText: "Pay now" } as const;

const named = (scope: Page | Locator, message: MessageDescriptor, locale?: AppLocale) =>
  scope.getByRole("button", { name: uiText(message, undefined, locale), exact: true });

/** An administrator with a file, a task of their own for its strings, and a finished QA scan. */
async function provision({
  strings = [CART, PAY],
  title = TASK,
  targetLocales = ["fr-FR"],
  findingKey = "home.title",
  fileName,
}: {
  strings?: readonly SeededString[];
  title?: string;
  targetLocales?: string[];
  findingKey?: string;
  fileName?: string;
} = {}) {
  const page = getE2ePage();
  const admin = await loginAsAdmin(page);
  const { project, file: seeded } = await provisionEditorFixture(admin, strings, { targetLocales });
  const file = fileName
    ? await seedSourceFile(project, fileName, [{ ...strings[0]!, key: "long" }])
    : seeded;
  const taskId = await seedStringsTask(project, {
    ownerUserId: project.userId,
    keyIds: Object.values(file.keyIds),
    title,
    targetLocales,
  });
  await seedScannedFindings(project, [findingKey]);
  return { page, project, file, taskId, title, findingKey, targetLocale: targetLocales[0]! };
}
type World = Awaited<ReturnType<typeof provision>>;

type CorePage = {
  name: string;
  url: string;
  /** On the page once its data is there. */
  content: (page: Page) => Locator;
  /** What people come to the page for. */
  actions: (page: Page, locale: AppLocale) => Locator[];
};

function corePages({ project, file, taskId, title, findingKey, targetLocale }: World): CorePage[] {
  const inOrganization = (path: string) => e2eUrl(organizationPath(project.organizationSlug, path));
  // My jobs shortens a long title.
  const myJob = (page: Page) =>
    page
      .getByTestId("page-my-jobs")
      .getByText(new RegExp(`^${TASK}`))
      .first();
  const openEditor = (page: Page, locale: AppLocale) =>
    page.getByRole("link", { name: uiText(jobMessages.openEditor, undefined, locale) }).first();
  return [
    {
      name: "Files",
      url: filesPageUrl(project),
      content: (page) => fileRow(page, file.sourcePath),
      actions: (page, locale) => [
        named(page, filesMessages.addFiles, locale),
        named(page, filesMessages.importTranslations, locale),
        fileRow(page, file.sourcePath),
      ],
    },
    {
      name: "Editor",
      url: contentEditorUrl(project, file.sourcePath, undefined, targetLocale),
      // A phone shows one string at a time, without the rows.
      content: (page) =>
        page.getByRole("textbox").and(page.locator("[contenteditable=true]")).first(),
      actions: (page, locale) => [
        named(page, contentEditorEditorPanelMessages.approve, locale).first(),
      ],
    },
    {
      name: "My jobs",
      url: inOrganization("/my-jobs"),
      content: myJob,
      actions: (page) => [myJob(page)],
    },
    {
      name: "Job",
      url: e2eUrl(jobPath(project, taskId)),
      content: (page) => page.getByTestId("page-job-detail").getByText(title).first(),
      actions: (page, locale) => [
        openEditor(page, locale),
        named(page, jobStatusDialogsMessages.markTaskDone, locale),
      ],
    },
    {
      name: "QA",
      url: inOrganization(`/projects/${project.projectId}/qa`),
      content: (page) => page.getByTestId("page-project-qa").getByText(findingKey).first(),
      actions: (page, locale) => [
        named(page, qaProjectMessages.openSettings, locale),
        named(page, qaProjectMessages.run, locale),
      ],
    },
  ];
}

async function visit(page: Page, { url, content }: CorePage) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await content(page).waitFor({ timeout: UI_TIMEOUT });
  await waitForSettledPage(page);
}

/**
 * Visits each core page. A failure names the page, because the checks are the same on all.
 * The editor's introduction is out of the way first.
 */
async function onEachPage(
  world: World,
  viewport: typeof DESKTOP,
  check: (corePage: CorePage) => Promise<void>,
  locale: AppLocale = DEFAULT_APP_LOCALE,
) {
  const { page, project, file, targetLocale } = world;
  await page.setViewportSize(DESKTOP);
  await setAppearance(project, { locale: DEFAULT_APP_LOCALE });
  await openContentEditor(page, project, file.sourcePath, undefined, targetLocale);
  await setAppearance(project, { locale });
  await page.setViewportSize(viewport);
  for (const corePage of corePages(world)) {
    try {
      await visit(page, corePage);
      await check(corePage);
    } catch (error) {
      throw new Error(`${corePage.name}: ${(error as Error).message}`, { cause: error });
    }
  }
}

/** Nothing runs out of the window, and the page's actions and its top and bottom bar work. */
async function expectFits(page: Page, corePage: CorePage, locale: AppLocale = DEFAULT_APP_LOCALE) {
  await expectNoSidewaysScroll(page);
  for (const action of corePage.actions(page, locale)) {
    await expectReachable(page, action);
  }
  const bars = page.locator("header, footer").locator("button:visible, a:visible");
  for (const control of await bars.all()) {
    await expectReachable(page, control);
  }
}

/** Moves to a file with the keyboard: Tab reaches the tree once, and the arrow keys its rows. */
async function goToFile(page: Page, row: Locator) {
  if (await isFocused(row)) {
    return;
  }
  const focusedRow = page.locator("[data-item-path]:focus");
  for (let presses = 0; presses < 80 && !(await focusedRow.count()); presses += 1) {
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Home");
  for (let presses = 0; presses < 12 && !(await isFocused(row)); presses += 1) {
    await page.keyboard.press("ArrowDown");
  }
  expect(await isFocused(row)).toBe(true);
}

/** Opens a file's menu with the keyboard and chooses one of its actions. */
async function chooseWithKeys(page: Page, row: Locator, label: MessageDescriptor) {
  await goToFile(page, row);
  await page.keyboard.press("Shift+F10");
  const item = fileMenuItem(page, label);
  await item.waitFor({ timeout: UI_TIMEOUT });
  await expect.poll(() => hasFocusInside(page.getByRole("menu").first())).toBe(true);
  for (let press = 0; press < 12 && !(await isFocused(item)); press += 1) {
    await page.keyboard.press("ArrowDown");
  }
  expect(await isFocused(item)).toBe(true);
  await page.keyboard.press("Enter");
}

async function press(page: Page, target: Locator, key = "Enter") {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

async function replaceText(page: Page, text: string) {
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
}

describe("Core pages: keyboard", () => {
  useE2eBrowser();

  // @journey home.devices > files.upload > review.approve > deliver.file > translate.file
  it(
    "uploads, translates, approves and downloads a file, and starts a job, without a mouse",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { project, file } = await provisionEditorFixture(await loginAsAdmin(page), [CART]);
      await openFilesPage(page, project, file.sourcePath);

      const picking = page.waitForEvent("filechooser");
      await press(page, addFilesButton(page));
      const name = "keyboard.json";
      await (
        await picking
      ).setFiles({
        name,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({ hello: "Hello", bye: "Goodbye" })),
      });
      await press(page, uploadButton(page));
      const row = fileRow(page, name);
      await row.waitFor({ timeout: UI_TIMEOUT });

      // The strings are there once the import, which runs in the background, is done.
      await expect
        .poll(() => readVersions(project.projectId, name), BACKGROUND_WORK)
        .toMatchObject([{ ingestState: "ingested" }]);
      await openFilesPage(page, project, name);
      await chooseWithKeys(page, row, menuMessages.openEditor);
      for (const message of [
        onboardingMessages.skip,
        contentEditorLayoutOnboardingMessages.skipTour,
      ]) {
        const skip = named(page, message);
        await press(page, skip);
        await skip.waitFor({ state: "hidden", timeout: UI_TIMEOUT });
      }

      // After an approval the next string's text box has the focus, ready to type in.
      const openBox = page.locator("[data-segment-row][data-focused]").getByRole("textbox");
      const first = rowTextBox(editorRow(page, "Hello"));
      await press(page, first, "ControlOrMeta+a");
      await page.keyboard.type("Bonjour");
      await page.keyboard.press("ControlOrMeta+Enter");
      const second = rowTextBox(editorRow(page, "Goodbye"));
      await second.waitFor({ timeout: UI_TIMEOUT });
      await expect.poll(() => isFocused(openBox)).toBe(true);
      await replaceText(page, "Au revoir");
      await page.keyboard.press("ControlOrMeta+Enter");
      await expect
        .poll(() => readTranslations(project.projectId), SAVED)
        .toMatchObject({
          hello: { text: "Bonjour", status: "approved" },
          bye: { text: "Au revoir", status: "approved" },
        });

      await openFilesPage(page, project, name);
      await chooseWithKeys(page, row, menuMessages.download);
      const download = page.getByRole("dialog", { name: uiText(downloadMessages.title) });
      await download.waitFor();
      await press(page, propertyField(download, uiText(downloadMessages.targetLocaleLabel)));
      await page.keyboard.type("fr-FR");
      await page.keyboard.press("Enter");
      const downloading = page.waitForEvent("download", { timeout: 60_000 });
      await press(page, named(download, downloadMessages.download));
      expect(JSON.parse(String(await readPlaywrightDownload(await downloading)))).toEqual({
        hello: "Bonjour",
        bye: "Au revoir",
      });

      await openFilesPage(page, project, name);
      await chooseWithKeys(page, row, menuMessages.translateWithAgent);
      const translate = page.getByRole("dialog", { name: uiText(translateMessages.title) });
      await translate.waitFor();
      await press(page, named(translate, translateMessages.submit));
      await translate.waitFor({ state: "hidden", timeout: UI_TIMEOUT });
      const isAgentJob = and(
        eq(schema.jobs.projectId, project.projectId),
        eq(schema.jobs.kind, "translation"),
      );
      await expect.poll(() => db.$count(schema.jobs, isAgentJob), SAVED).toBe(1);
    },
  );

  // @journey home.devices > files.move > edit.done > qa.settings
  it(
    "gives focus back to what opened each dialog of the files, job and QA pages",
    { timeout: TEST_TIMEOUT },
    async () => {
      const { page, project, file, taskId } = await provision();
      await openFilesPage(page, project, file.sourcePath);
      await expectFocusReturns(
        page,
        named(page, filesMessages.importTranslations),
        uiText(importMessages.title),
      );
      const row = fileRow(page, file.sourcePath);
      const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog"));
      for (const action of [
        menuMessages.translateWithAgent,
        menuMessages.importTranslations,
        menuMessages.download,
        menuMessages.moveFile,
        menuMessages.deleteFile,
      ]) {
        await chooseWithKeys(page, row, action);
        await expectDialogReturnsFocus(page, dialog, row);
      }

      await openJobPage(page, project, taskId);
      const markDone = named(page, jobStatusDialogsMessages.markTaskDone);
      await press(page, markDone);
      await expectDialogReturnsFocus(page, dialog, markDone);

      await openProjectQa(page, project);
      await expectFocusReturns(
        page,
        named(page, qaProjectMessages.openSettings),
        uiText(qaSettingsDialogMessages.title),
      );
    },
  );
});

describe("Core pages: announcements", () => {
  useE2eBrowser();

  // @journey home.devices > files.upload
  it(
    "tells a screen reader about finished and failed uploads",
    { timeout: TEST_TIMEOUT },
    async () => {
      const { page, project, file } = await provision();
      await openFilesPage(page, project, file.sourcePath);
      const expectHeard = await recordAnnouncements(page);
      await pickUploadFiles(page, [
        { name: "heard.json", mimeType: "application/json", content: '{"hello":"Hello"}' },
      ]);
      await uploadButton(page).click();
      await expectHeard(uiText(filesMessages.uploadSuccess, { count: 1 }));

      await pickUploadFiles(page, [
        { name: "broken.json", mimeType: "application/json", content: '{"hello":' },
      ]);
      const isUpload = (url: URL) => url.pathname.includes("/files");
      await page.route(isUpload, (route) =>
        route.request().method() === "GET" ? route.fallback() : route.abort(),
      );
      await uploadButton(page).click();
      await expectHeard("broken.json");
      await page.unroute(isUpload);
    },
  );

  // @journey home.devices > review.approve
  it(
    "tells a screen reader that a translation is saved, or was not",
    { timeout: TEST_TIMEOUT },
    async () => {
      const { page, project, file } = await provision();
      await openContentEditor(page, project, file.sourcePath);
      const expectHeard = await recordAnnouncements(page);
      await rowTextBox(editorRow(page, CART.sourceText)).focus();
      await replaceText(page, "Mon panier");
      await page.keyboard.press("ControlOrMeta+Enter");
      await expectHeard(uiText(contentEditorSyncStatusMessages.saved));

      const refusal = "The server refused this text";
      await page.route(isSaveUrl, (route) =>
        route.fulfill({
          status: 400,
          headers: { "access-control-allow-origin": "*" },
          json: { error: "bad_request", message: refusal },
        }),
      );
      const next = rowTextBox(editorRow(page, PAY.sourceText));
      await expect.poll(() => isFocused(next)).toBe(true);
      await replaceText(page, "Payer");
      await page.keyboard.press("ControlOrMeta+Enter");
      await expectHeard(refusal);
      await page.unroute(isSaveUrl);
    },
  );

  // @journey home.devices > query.screenshot.html
  it(
    "tells a screen reader when an HTML preview is uploaded",
    { timeout: TEST_TIMEOUT },
    async () => {
      const { page, project } = await provision();
      await openScreenshotsPage(page, project);
      const expectHeard = await recordAnnouncements(page);
      const bundle = await previewBundle({
        screenId: "cart",
        title: "Cart",
        nodes: [{ id: "cart", key: CART.key, text: CART.sourceText }],
      });
      const [picker] = await Promise.all([
        page.waitForEvent("filechooser"),
        named(page, captureMessages.uploadButton).click(),
      ]);
      await picker.setFiles(bundle);
      await expectHeard(uiText(captureMessages.uploadDone));
    },
  );
});

describe("Core pages: layout", () => {
  useE2eBrowser();

  afterEach(async () => {
    const page = getE2ePage();
    await page.setViewportSize(DESKTOP);
    await page.emulateMedia({ reducedMotion: null });
  });

  const longWorld = () =>
    provision({
      strings: [{ ...CART, key: `cart.${LONG_WORD.slice(0, 90)}`, text: LONG_TEXT }, PAY],
      title: `${TASK} ${LONG_WORD.slice(0, 90)}`,
      findingKey: `home.title.${LONG_WORD.slice(0, 90)}`,
      fileName: `${LONG_WORD.slice(0, 90)}.json`,
    });

  // @journey home.devices
  it("fits a phone, with long names and translations", { timeout: TEST_TIMEOUT }, async () => {
    const world = await longWorld();
    await onEachPage(world, PHONE, (corePage) => expectFits(world.page, corePage));
  });

  // @journey home.devices
  it(
    "has room for German on a phone and at a zoom of 200%",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await provision();
      for (const viewport of [PHONE, ZOOMED]) {
        await onEachPage(
          world,
          viewport,
          (corePage) => expectFits(world.page, corePage, "de-DE"),
          "de-DE",
        );
      }
    },
  );

  // @journey home.devices
  it("can be read in the dark theme", { timeout: TEST_TIMEOUT }, async () => {
    const world = await provision();
    const { page, project } = world;
    await setAppearance(project, { theme: "dark" });
    await onEachPage(world, DESKTOP, async () => {
      const background = await textContrast(page.locator("main").first());
      expect(background.background).toBeLessThan(0.1);
      expect(await faintTexts(page)).toEqual([]);
    });
  });

  // @journey home.devices
  it(
    "mirrors for right-to-left, and keeps each text's own direction",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await provision({ targetLocales: ["ar-SA"] });
      const { page, project } = world;
      await seedTranslations(project, "ar-SA", {
        [CART.key]: { text: "سلة التسوق", status: "draft" },
      });
      const directionOf = (locator: Locator) =>
        locator.evaluate((element) => getComputedStyle(element).direction);
      await onEachPage(world, DESKTOP, async (corePage) => {
        // The app has no right-to-left language yet, so the test turns the page around itself.
        await page.evaluate(() => {
          document.documentElement.dir = "rtl";
        });
        const sidebar = page.locator("[data-slot=sidebar-container]:visible, aside:visible");
        const main = (await page.locator("main").first().boundingBox())!;
        const side = (await sidebar.first().boundingBox())!;
        expect(side.x).toBeGreaterThan(main.x);
        await expectFits(page, corePage);
        if (corePage.name === "Editor") {
          const row = page.locator("[data-segment-row][data-focused]");
          expect(await directionOf(row.getByText(CART.sourceText, { exact: true }))).toBe("ltr");
          expect(await directionOf(rowTextBox(row))).toBe("rtl");
        }
      });
    },
  );

  // @journey home.devices
  it(
    "opens and closes everything for people who turned animations off",
    { timeout: TEST_TIMEOUT },
    async () => {
      const { page, project, file, taskId } = await provision({
        strings: [CART, { ...PAY, text: "Payer" }],
      });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openFilesPage(page, project, file.sourcePath);
      const row = fileRow(page, file.sourcePath);
      const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog"));
      await chooseWithKeys(page, row, menuMessages.moveFile);
      await expectDialogReturnsFocus(page, dialog, row);

      await openJobPage(page, project, taskId);
      await named(page, jobStatusDialogsMessages.markTaskDone).click();
      await named(dialog, jobStatusDialogsMessages.markTaskDone).click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT });

      await openContentEditor(page, project, file.sourcePath);
      await rowTextBox(editorRow(page, CART.sourceText)).focus();
      await page.keyboard.press("ControlOrMeta+Enter");
      await expect
        .poll(() => isFocused(rowTextBox(editorRow(page, PAY.sourceText))), SAVED)
        .toBe(true);
    },
  );
});
