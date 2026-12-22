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
import { and, eq, inArray } from "drizzle-orm";
import JSZip from "jszip";
import mammoth from "mammoth";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";
import { parse as parseYaml } from "yaml";

import { downloadTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/download-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { db, schema } from "@/lib/database/client";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import type { SeededString } from "../helpers/content-editor-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { createBranch } from "../helpers/project-branches";
import { chooseFileAction, openFilesPage, readPlaywrightDownload } from "../helpers/project-files";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const BRANCH = "release-emails";

const HOME = "app/home.json";
const SETTINGS = "app/settings.json";
const HOME_SOURCE = { welcome: "Welcome back", signOut: "Sign out" };
const SETTINGS_SOURCE = { save: "Save", cancel: "Cancel" };

type Status = NonNullable<SeededString["status"]>;
/** Translations by source text. The key a string gets depends on its file's format. */
type Translations = Record<string, { text: string; status?: Status }>;

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** The strings of one file on `main`, by source text. */
async function readKeyIds(projectId: string, sourcePath: string) {
  const { projectTranslationKeys: keys, repositorySourceFiles: files } = schema;
  const rows = await db
    .select({ id: keys.id, sourceText: keys.sourceText })
    .from(keys)
    .innerJoin(files, eq(files.id, keys.repositorySourceFileId))
    .where(
      and(
        eq(keys.projectId, projectId),
        eq(files.sourcePath, sourcePath),
        eq(keys.branchName, "main"),
      ),
    );
  return new Map(rows.map(({ id, sourceText }) => [sourceText, id]));
}

/** Changes one translation on `BRANCH` and leaves the same text on `main` as it is. */
async function changeBranchTranslation(projectId: string, from: string, to: string) {
  const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
  const changed = await db
    .update(translations)
    .set({ text: to })
    .where(
      and(
        eq(translations.projectId, projectId),
        eq(translations.text, from),
        inArray(
          translations.translationKeyId,
          db
            .select({ id: keys.id })
            .from(keys)
            .where(and(eq(keys.projectId, projectId), eq(keys.branchName, BRANCH))),
        ),
      ),
    )
    .returning({ id: translations.id });
  expect(changed).toHaveLength(1);
}

/** Signs in as a new admin with a project in these languages and a way to add files to it. */
async function provisionProject(targetLocales: string[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Zip download E2E", {
    targetLocales,
  });
  const { secret } = await createApiKey(page, identity);

  /** Uploads a file, waits for its import and adds these translations, approved by default. */
  const addFile = async (
    sourcePath: string,
    content: string | Uint8Array<ArrayBuffer>,
    sourceTexts: readonly string[],
    translations: Record<string, Translations> = {},
  ) => {
    await uploadSourceFile(
      secret,
      project.projectId,
      sourcePath,
      content,
      sourcePath.split("/").at(-1),
    );
    const keyIds = await vi.waitFor(async () => {
      const found = await readKeyIds(project.projectId, sourcePath);
      expect([...found.keys()]).toEqual(expect.arrayContaining([...sourceTexts]));
      return found;
    }, BACKGROUND_WORK);
    const rows = Object.entries(translations).flatMap(([targetLocale, byText]) =>
      Object.entries(byText).map(([sourceText, { text, status = "approved" }]) => ({
        organizationId: project.organizationId,
        projectId: project.projectId,
        translationKeyId: keyIds.get(sourceText)!,
        targetLocale,
        text,
        status,
      })),
    );
    if (rows.length > 0) {
      await db.insert(schema.projectTranslations).values(rows);
    }
  };

  return { page, project, addFile };
}

type ZipOptions = {
  /** Every file to put in the zip. The first is the one whose menu opens the dialog. */
  sourcePaths: readonly [string, ...string[]];
  /** One language; every language when left out. */
  locale?: string;
  branch?: string;
  approvedOnly?: boolean;
  skipUntranslatedStrings?: boolean;
  skipUntranslatedFiles?: boolean;
};

/** Opens the Download dialog from the first file's menu and makes these choices. */
async function openDownloadDialog(
  page: Page,
  project: NativeProjectFixture,
  { sourcePaths, locale, branch, ...options }: ZipOptions,
) {
  const [first, ...others] = sourcePaths;
  await openFilesPage(page, project, first, branch);
  await chooseFileAction(page, first, projectFileTreeContextMenuMessages.download);
  const dialog = page.getByRole("dialog", {
    name: uiText(downloadTranslationsDialogMessages.title),
  });
  await dialog.waitFor({ state: "visible" });
  for (const sourcePath of others) {
    await dialog.getByRole("checkbox", { name: sourcePath, exact: true }).check();
  }
  await dialog
    .getByRole("radio", {
      name: locale ?? uiText(downloadTranslationsDialogMessages.allLocales),
      exact: true,
    })
    .check();
  for (const option of [
    "approvedOnly",
    "skipUntranslatedStrings",
    "skipUntranslatedFiles",
  ] as const) {
    if (options[option]) {
      await dialog
        .getByRole("checkbox", { name: uiText(downloadTranslationsDialogMessages[option]) })
        .check();
    }
  }
  const submit = dialog.getByRole("button", {
    name: uiText(downloadTranslationsDialogMessages.download),
    exact: true,
  });
  return { dialog, submit };
}

function toast(page: Page, text: string) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

/** The project's only build, as the database has it. */
async function readBuild(projectId: string) {
  const { projectTranslationBuilds: builds } = schema;
  const rows = await db
    .select({
      id: builds.id,
      status: builds.status,
      branchName: builds.branchName,
      fileCount: builds.fileCount,
      skipped: builds.skipped,
      failures: builds.failures,
      error: builds.error,
    })
    .from(builds)
    .where(eq(builds.projectId, projectId));
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

/**
 * Downloads a zip from the Files page. Checks that the page and the database both say the build
 * finished with every file in the zip, and returns the files by path.
 */
async function downloadZip(page: Page, project: NativeProjectFixture, options: ZipOptions) {
  const { dialog, submit } = await openDownloadDialog(page, project, options);
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: BACKGROUND_WORK.timeout }),
    submit.click(),
  ]);
  const zip = await JSZip.loadAsync(await readPlaywrightDownload(download), { checkCRC32: true });
  const files: Record<string, Buffer> = {};
  for (const entry of Object.values(zip.files)) {
    if (!entry.dir) {
      files[entry.name] = await entry.async("nodebuffer");
    }
  }
  const count = Object.keys(files).length;
  await toast(page, uiText(downloadTranslationsDialogMessages.buildSuccess, { count })).waitFor({
    state: "visible",
  });
  await dialog.waitFor({ state: "hidden" });

  const build = await readBuild(project.projectId);
  expect(build).toMatchObject({
    status: "finished",
    branchName: options.branch ?? "main",
    fileCount: count,
    failures: [],
    error: null,
  });
  return { files, build, filename: download.suggestedFilename() };
}

/** The files of a zip that holds only JSON, parsed. */
function parseJsonFiles(files: Record<string, Buffer>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(files).map(([path, content]) => [path, JSON.parse(content.toString("utf8"))]),
  );
}

/** Checks that the page names exactly these files and languages as left out of the zip. */
async function expectLeftOut(page: Page, files: { sourcePath: string; locale: string }[]) {
  const warning = toast(
    page,
    uiText(downloadTranslationsDialogMessages.buildIncomplete, { count: files.length }),
  );
  await warning.waitFor({ state: "visible" });
  expect(await warning.getByRole("listitem").allTextContents()).toEqual(
    files.map((file) => uiText(downloadTranslationsDialogMessages.buildLeftOutFile, file)),
  );
}

describe("downloading translations as a zip", () => {
  useE2eBrowser();

  it(
    "puts two files in one language into the zip",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH, GERMAN]);
      await addFile(HOME, json(HOME_SOURCE), Object.values(HOME_SOURCE), {
        [FRENCH]: {
          "Welcome back": { text: "Bon retour" },
          "Sign out": { text: "Se déconnecter" },
        },
        [GERMAN]: { "Welcome back": { text: "Willkommen zurück" } },
      });
      await addFile(SETTINGS, json(SETTINGS_SOURCE), Object.values(SETTINGS_SOURCE), {
        [FRENCH]: { Save: { text: "Enregistrer" }, Cancel: { text: "Annuler" } },
      });

      const { files, build } = await downloadZip(page, project, {
        sourcePaths: [HOME, SETTINGS],
        locale: FRENCH,
      });

      expect(parseJsonFiles(files)).toEqual({
        [`${FRENCH}/${HOME}`]: { welcome: "Bon retour", signOut: "Se déconnecter" },
        [`${FRENCH}/${SETTINGS}`]: { save: "Enregistrer", cancel: "Annuler" },
      });
      expect(build.skipped).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "puts one file in every language into the zip",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH, GERMAN]);
      await addFile(SETTINGS, json(SETTINGS_SOURCE), Object.values(SETTINGS_SOURCE), {
        [FRENCH]: { Save: { text: "Enregistrer" }, Cancel: { text: "Annuler" } },
        [GERMAN]: { Save: { text: "Speichern" }, Cancel: { text: "Abbrechen" } },
      });

      const { files, build } = await downloadZip(page, project, { sourcePaths: [SETTINGS] });

      expect(parseJsonFiles(files)).toEqual({
        [`${FRENCH}/${SETTINGS}`]: { save: "Enregistrer", cancel: "Annuler" },
        [`${GERMAN}/${SETTINGS}`]: { save: "Speichern", cancel: "Abbrechen" },
      });
      expect(build.skipped).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "keeps text nobody approved out of every file when asked for approved translations only",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH, GERMAN]);
      await addFile(HOME, json(HOME_SOURCE), Object.values(HOME_SOURCE), {
        [FRENCH]: {
          "Welcome back": { text: "Bon retour" },
          "Sign out": { text: "Se déconnecter", status: "needs_review" },
        },
        [GERMAN]: {
          "Welcome back": { text: "Willkommen zurück", status: "draft" },
          "Sign out": { text: "Abmelden" },
        },
      });
      await addFile(SETTINGS, json(SETTINGS_SOURCE), Object.values(SETTINGS_SOURCE), {
        [FRENCH]: {
          Save: { text: "Enregistrer", status: "draft" },
          Cancel: { text: "Annuler" },
        },
        [GERMAN]: {
          Save: { text: "Speichern", status: "needs_review" },
          Cancel: { text: "Abbrechen", status: "needs_review" },
        },
      });

      const { files } = await downloadZip(page, project, {
        sourcePaths: [HOME, SETTINGS],
        approvedOnly: true,
      });

      expect(parseJsonFiles(files)).toEqual({
        [`${FRENCH}/${HOME}`]: { ...HOME_SOURCE, welcome: "Bon retour" },
        [`${GERMAN}/${HOME}`]: { ...HOME_SOURCE, signOut: "Abmelden" },
        [`${FRENCH}/${SETTINGS}`]: { ...SETTINGS_SOURCE, cancel: "Annuler" },
        [`${GERMAN}/${SETTINGS}`]: SETTINGS_SOURCE,
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "leaves untranslated strings out of JSON and YAML files when asked",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH, GERMAN]);
      const yamlPath = "app/emails.yaml";
      await addFile(HOME, json(HOME_SOURCE), Object.values(HOME_SOURCE), {
        [FRENCH]: { "Welcome back": { text: "Bon retour" } },
      });
      await addFile(
        yamlPath,
        "subject: Your order\nfooter: Thanks for shopping\n",
        ["Your order", "Thanks for shopping"],
        { [FRENCH]: { "Your order": { text: "Votre commande" } } },
      );

      const { files } = await downloadZip(page, project, {
        sourcePaths: [HOME, yamlPath],
        locale: FRENCH,
        skipUntranslatedStrings: true,
      });

      expect(Object.keys(files).toSorted()).toEqual([`${FRENCH}/${yamlPath}`, `${FRENCH}/${HOME}`]);
      expect(JSON.parse(files[`${FRENCH}/${HOME}`]!.toString("utf8"))).toEqual({
        welcome: "Bon retour",
      });
      expect(parseYaml(files[`${FRENCH}/${yamlPath}`]!.toString("utf8"))).toEqual({
        subject: "Votre commande",
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "leaves out a file with no translations when asked, and names it",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH, GERMAN]);
      await addFile(HOME, json(HOME_SOURCE), Object.values(HOME_SOURCE), {
        [FRENCH]: { "Welcome back": { text: "Bon retour" } },
      });
      await addFile(SETTINGS, json(SETTINGS_SOURCE), Object.values(SETTINGS_SOURCE));

      const { files, build } = await downloadZip(page, project, {
        sourcePaths: [HOME, SETTINGS],
        locale: FRENCH,
        skipUntranslatedFiles: true,
      });

      expect(parseJsonFiles(files)).toEqual({
        [`${FRENCH}/${HOME}`]: { ...HOME_SOURCE, welcome: "Bon retour" },
      });
      await expectLeftOut(page, [{ sourcePath: SETTINGS, locale: FRENCH }]);
      expect(build.skipped).toEqual([
        { sourcePath: SETTINGS, locale: FRENCH, reason: "file_untranslated" },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "leaves out a language with no translations when asked, and names it",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH, GERMAN]);
      await addFile(HOME, json(HOME_SOURCE), Object.values(HOME_SOURCE), {
        [FRENCH]: { "Welcome back": { text: "Bon retour" } },
      });

      const { files, build } = await downloadZip(page, project, {
        sourcePaths: [HOME],
        skipUntranslatedFiles: true,
      });

      expect(parseJsonFiles(files)).toEqual({
        [`${FRENCH}/${HOME}`]: { ...HOME_SOURCE, welcome: "Bon retour" },
      });
      await expectLeftOut(page, [{ sourcePath: HOME, locale: GERMAN }]);
      expect(build.skipped).toEqual([
        { sourcePath: HOME, locale: GERMAN, reason: "file_untranslated" },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "downloads nothing, and says so, when no chosen file has translations",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH, GERMAN]);
      await addFile(HOME, json(HOME_SOURCE), Object.values(HOME_SOURCE));
      let downloaded = false;
      page.on("download", () => {
        downloaded = true;
      });

      const { dialog, submit } = await openDownloadDialog(page, project, {
        sourcePaths: [HOME],
        skipUntranslatedFiles: true,
      });
      await submit.click();

      await toast(page, uiText(downloadTranslationsDialogMessages.buildEmpty)).waitFor({
        state: "visible",
        timeout: BACKGROUND_WORK.timeout,
      });
      // The dialog stays open so the person can change the options.
      expect(await dialog.isVisible()).toBe(true);
      expect(downloaded).toBe(false);
      expect(await readBuild(project.projectId)).toMatchObject({
        status: "finished",
        fileCount: 0,
        skipped: [FRENCH, GERMAN].map((locale) => ({
          sourcePath: HOME,
          locale,
          reason: "file_untranslated",
        })),
        failures: [],
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "keeps both files when two would get the same path in the zip",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH]);
      const catalog = (msgid: string) =>
        [
          'msgid ""',
          'msgstr ""',
          '"Content-Type: text/plain; charset=UTF-8\\n"',
          "",
          `msgid "${msgid}"`,
          'msgstr ""',
          "",
        ].join("\n");
      // A filled-in template is written as .po, so both files become messages.po.
      await addFile("messages.po", catalog("Save"), ["Save"], {
        [FRENCH]: { Save: { text: "Enregistrer" } },
      });
      await addFile("messages.pot", catalog("Cancel"), ["Cancel"], {
        [FRENCH]: { Cancel: { text: "Annuler" } },
      });

      const { files } = await downloadZip(page, project, {
        sourcePaths: ["messages.po", "messages.pot"],
        locale: FRENCH,
      });

      expect(Object.keys(files).toSorted()).toEqual([
        `${FRENCH}-2/messages.po`,
        `${FRENCH}/messages.po`,
      ]);
      const texts = Object.values(files).map((content) => content.toString("utf8"));
      expect(texts.filter((text) => text.includes('msgstr "Enregistrer"'))).toHaveLength(1);
      expect(texts.filter((text) => text.includes('msgstr "Annuler"'))).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "writes a Word file in the zip that opens as a document",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH, GERMAN]);
      const wordPath = "report.docx";
      const source = new Uint8Array(await ooxmlFixture("docx-basic"));
      await addFile(wordPath, source, ["Quarterly report", "Cell text"], {
        [FRENCH]: {
          "Quarterly report": { text: "Rapport trimestriel" },
          "Cell text": { text: "Texte de cellule" },
        },
        [GERMAN]: { "Quarterly report": { text: "Quartalsbericht" } },
      });

      const { files } = await downloadZip(page, project, { sourcePaths: [wordPath] });

      expect(Object.keys(files).toSorted()).toEqual([
        `${GERMAN}/${wordPath}`,
        `${FRENCH}/${wordPath}`,
      ]);
      const readText = async (locale: string) =>
        (await mammoth.extractRawText({ buffer: files[`${locale}/${wordPath}`]! })).value;
      const french = await readText(FRENCH);
      expect(french).toContain("Rapport trimestriel");
      expect(french).toContain("Texte de cellule");
      expect(french).not.toContain("Quarterly report");
      const german = await readText(GERMAN);
      expect(german).toContain("Quartalsbericht");
      expect(german).toContain("Cell text");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "builds the selected branch's text and names the zip after the branch",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH, GERMAN]);
      await addFile(SETTINGS, json(SETTINGS_SOURCE), Object.values(SETTINGS_SOURCE), {
        [FRENCH]: { Save: { text: "Enregistrer" }, Cancel: { text: "Annuler" } },
        [GERMAN]: { Save: { text: "Speichern" }, Cancel: { text: "Abbrechen" } },
      });
      await createBranch(page, project, BRANCH);
      await changeBranchTranslation(project.projectId, "Enregistrer", "Sauvegarder");

      const { files, build, filename } = await downloadZip(page, project, {
        sourcePaths: [SETTINGS],
        branch: BRANCH,
      });

      expect(filename).toBe(`translations-${BRANCH}-${build.id.slice(0, 8)}.zip`);
      expect(parseJsonFiles(files)).toEqual({
        [`${FRENCH}/${SETTINGS}`]: { save: "Sauvegarder", cancel: "Annuler" },
        [`${GERMAN}/${SETTINGS}`]: { save: "Speichern", cancel: "Abbrechen" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "does not offer all languages in a project with one",
    async () => {
      const { page, project, addFile } = await provisionProject([FRENCH]);
      await addFile(HOME, json(HOME_SOURCE), Object.values(HOME_SOURCE));

      const { dialog } = await openDownloadDialog(page, project, {
        sourcePaths: [HOME],
        locale: FRENCH,
      });

      expect(await dialog.getByRole("radio").count()).toBe(1);
      expect(
        await dialog
          .getByRole("radio", { name: uiText(downloadTranslationsDialogMessages.allLocales) })
          .count(),
      ).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
