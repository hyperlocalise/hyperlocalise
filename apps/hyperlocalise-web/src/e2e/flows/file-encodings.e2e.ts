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
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { importTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/import-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { projectFilesTreeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-tree.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG } from "@/lib/flags/workos-flag-entities";
import { NOT_UTF8_REASON } from "@/lib/projects/files/text-file-encoding";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  readTranslations,
  SAVED,
  seedTranslations,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { showView, waitForSegments } from "../helpers/document-fixture";
import {
  ENCODED_FILES,
  type FileTexts,
  jsonText,
  SOURCE_TEXTS,
  stringsText,
  utf16,
  windows1252Csv,
  windowsLines,
  withByteOrderMark,
} from "../helpers/encoded-files";
import {
  addSourceFile,
  downloadJobOutput,
  type JobWorkspace,
  PIPELINE_RUN,
  signInToNewWorkspace,
  startFileJob,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import { FRENCH } from "../helpers/file-round-trip";
import { readFileStrings } from "../helpers/file-settings";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  chooseFileAction,
  downloadApprovedTranslations,
  downloadTranslations,
  fileRow,
  gotoFilesPage,
  openFilesPage,
  pickUploadFiles,
  readVersions,
  type UploadFile,
  uploadFileInBrowser,
  uploadPickedFiles,
  translateFileAndWait,
  waitForImport,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";
import { downloadZip } from "../helpers/zip-download";

/**
 * Files that are not plain UTF-8 with Unix line endings. Xcode, Excel and Windows editors save such
 * files, and a download must have the encoding and line endings of the source file. So these tests
 * compare the bytes of a download, not its text.
 */
const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;

/** What a person types for `save`. */
const HAND_TRANSLATION = "Enregistrer le café 🎉";

/** What the AI mock answers. */
const aiTranslation = (text: string) => `[${FRENCH}] ${text}`;

const upload = (name: string, content: string | Buffer): UploadFile => ({
  name,
  mimeType: "application/octet-stream",
  content,
});

async function provisionProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "File encodings E2E", {
    targetLocales: [FRENCH],
  });
  return { page, project, projectId: project.projectId };
}

/** The French translations of a project by source text, because each format makes its own keys. */
async function readFrenchBySource(projectId: string, sourcePath: string) {
  const strings = await readFileStrings(projectId, sourcePath, FRENCH);
  return Object.fromEntries(
    Object.values(strings).map(({ sourceText, text, status }) => [sourceText, { text, status }]),
  );
}

/** Why the import of a file's newest version failed. */
async function readIngestError(projectId: string, sourcePath: string) {
  const [version] = await readVersions(projectId, sourcePath);
  const [row] = await db
    .select({ error: schema.repositorySourceFileVersions.ingestError })
    .from(schema.repositorySourceFileVersions)
    .where(eq(schema.repositorySourceFileVersions.id, version!.id));
  return row!.error;
}

describe("the encoding and line endings of a file", () => {
  useE2eBrowser();

  // @journey files.format.encoding
  it.each(ENCODED_FILES)(
    "keeps them in the download: $name",
    async ({ filename, frenchFilename, write }) => {
      const { page, project, projectId } = await provisionProject();
      await uploadFileInBrowser(page, project, upload(filename, write(SOURCE_TEXTS)));
      await waitForSegments(projectId, [SOURCE_TEXTS.save, SOURCE_TEXTS.party], BACKGROUND_WORK);

      const jobs = await translateFileAndWait(page, project, filename);
      expect(jobs.map(({ status }) => status)).toEqual(["succeeded"]);
      const byAi = (text: string) => ({ text: aiTranslation(text), status: "needs_review" });
      expect(await readFrenchBySource(projectId, filename)).toEqual({
        [SOURCE_TEXTS.save]: byAi(SOURCE_TEXTS.save),
        [SOURCE_TEXTS.party]: byAi(SOURCE_TEXTS.party),
      });

      await openContentEditor(page, project, filename);
      if (filename.endsWith(".md")) {
        // A document opens on its preview. The rows are in the tab beside it.
        await showView(page, "grid");
      }
      const row = editorRow(page, SOURCE_TEXTS.save);
      await typeTranslation(page, row, HAND_TRANSLATION);
      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect(await readFrenchBySource(projectId, filename)).toEqual({
          [SOURCE_TEXTS.save]: { text: HAND_TRANSLATION, status: "approved" },
          [SOURCE_TEXTS.party]: byAi(SOURCE_TEXTS.party),
        });
      }, SAVED);

      await openFilesPage(page, project, filename);
      const all = await downloadTranslations(page, filename, FRENCH);
      expect(all.filename).toBe(frenchFilename);
      expectBytes(
        all.content,
        write(SOURCE_TEXTS, {
          save: HAND_TRANSLATION,
          party: aiTranslation(SOURCE_TEXTS.party),
        }),
      );
      // `party` is not approved, so it is as the source file has it.
      const approved = await downloadApprovedTranslations(page, filename, FRENCH);
      expectBytes(approved.content, write(SOURCE_TEXTS, { save: HAND_TRANSLATION }));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.encoding
  it.each([
    {
      name: "JSON gets a byte order mark and Windows line endings",
      filename: "messages.json",
      before: (texts: FileTexts) => Buffer.from(jsonText(texts)),
      after: (texts: FileTexts) => withByteOrderMark(windowsLines(jsonText(texts))),
    },
    {
      name: ".strings goes from UTF-8 to UTF-16",
      filename: "Localizable.strings",
      before: (texts: FileTexts) => Buffer.from(stringsText(texts)),
      after: (texts: FileTexts) => utf16(stringsText(texts), "little"),
    },
  ])(
    "counts no string as changed in a new version with others: $name",
    async ({ filename, before, after }) => {
      const { page, project, projectId } = await provisionProject();
      const uploadVersion = (content: Buffer) =>
        waitForImport(projectId, filename, undefined, () =>
          uploadFileInBrowser(page, project, upload(filename, content)),
        );
      await uploadVersion(before(SOURCE_TEXTS));
      const french = { save: "Enregistrer le café", party: "Fête 🎊 cafe\u0301 𠮷" };
      await seedTranslations(project, FRENCH, {
        save: { text: french.save, status: "approved" },
        party: { text: french.party, status: "approved" },
      });
      const strings = await readFileStrings(projectId, filename);
      expect(strings).toMatchObject({
        save: { sourceText: SOURCE_TEXTS.save, text: french.save, status: "approved" },
        party: { sourceText: SOURCE_TEXTS.party, text: french.party, status: "approved" },
      });

      await uploadVersion(after(SOURCE_TEXTS));

      // The ids are part of the comparison. A changed string would be back in review.
      expect(await readFileStrings(projectId, filename)).toEqual(strings);
      const { content } = await downloadApprovedTranslations(page, filename, FRENCH);
      expectBytes(content, after(french));
    },
    TEST_TIMEOUT_MS,
  );
});

describe("a text over two lines", () => {
  useE2eBrowser();

  // These two formats keep the line break of the file inside the string.
  // @journey files.format.encoding
  it.each([
    {
      filename: "notes.txt",
      write: (help: string, pay: string) => `${help}\n\n${pay}\n`,
    },
    {
      filename: "Localizable.strings",
      write: (help: string, pay: string) => `"help" = "${help}";\n"pay" = "${pay}";\n`,
    },
  ])(
    "is not counted as changed when a new version has Windows line endings: $filename",
    async ({ filename, write }) => {
      const { page, project, projectId } = await provisionProject();
      const uploadVersion = (content: string) =>
        waitForImport(projectId, filename, undefined, () =>
          uploadFileInBrowser(page, project, upload(filename, content)),
        );
      const source = write("Need a hand?\nWrite to us", "Pay now");
      await uploadVersion(source);
      const before = await readFileStrings(projectId, filename);
      const french = ["Besoin d'aide ? Écrivez-nous", "Payer"];
      await seedTranslations(
        project,
        FRENCH,
        Object.fromEntries(
          Object.keys(before).map((key, index) => [
            key,
            { text: french[index]!, status: "approved" },
          ]),
        ),
      );

      await uploadVersion(windowsLines(source));

      const after = Object.entries(await readFileStrings(projectId, filename));
      expect(after.map(([key, { id, text, status }]) => ({ key, id, text, status }))).toEqual(
        Object.entries(before).map(([key, { id }], index) => ({
          key,
          id,
          text: french[index],
          status: "approved",
        })),
      );
      const { content } = await downloadApprovedTranslations(page, filename, FRENCH);
      expectBytes(content, Buffer.from(windowsLines(write(french[0]!, french[1]!))));
    },
    TEST_TIMEOUT_MS,
  );
});

describe("the file of a job on the queued pipeline", () => {
  useE2eBrowser();

  let workspace: JobWorkspace;

  beforeAll(async () => {
    workspace = await signInToNewWorkspace();
    await enableWorkspaceFlag(workspace.identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
  }, 180_000);

  // @journey files.format.encoding
  it.each([
    { fileFormat: "strings", name: ".strings in UTF-16 BE" },
    { fileFormat: "csv", name: "CSV with a byte order mark and Windows line endings" },
  ])(
    "has the encoding and line endings of the source file: $name",
    async ({ fileFormat, name }) => {
      const { filename, frenchFilename, write } = ENCODED_FILES.find((file) => file.name === name)!;
      const file = await addSourceFile(workspace, {
        filename,
        fileFormat,
        content: write(SOURCE_TEXTS),
        strings: SOURCE_TEXTS,
      });
      const job = await waitForFileJob(await startFileJob(file));
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      expect(job.runId).toMatch(PIPELINE_RUN);

      const output = await downloadJobOutput(file.secret, job.outcome, FRENCH);
      expect(output.filename).toBe(frenchFilename);
      expectBytes(
        output.content,
        write(SOURCE_TEXTS, {
          save: aiTranslation(SOURCE_TEXTS.save),
          party: aiTranslation(SOURCE_TEXTS.party),
        }),
      );
    },
    TEST_TIMEOUT_MS,
  );
});

describe("the name of the file a job makes", () => {
  useE2eBrowser();

  // @journey files.format.encoding
  it.each([
    { runs: "in the sandbox", pipeline: false },
    { runs: "on the queued pipeline", pipeline: true },
  ])(
    "keeps accents, spaces and Japanese characters: $runs",
    async ({ pipeline }) => {
      const workspace = await signInToNewWorkspace();
      if (pipeline) {
        await enableWorkspaceFlag(workspace.identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
      }
      const file = await addSourceFile(workspace, {
        filename: "Crème 日本語 page.json",
        strings: { pay: "Pay now" },
      });
      const job = await waitForFileJob(await startFileJob(file));
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      expect(PIPELINE_RUN.test(job.runId ?? "")).toBe(pipeline);

      const output = await downloadJobOutput(file.secret, job.outcome, FRENCH);
      expect(output.filename).toBe("Crème 日本語 page-fr-FR.json");
      expect(JSON.parse(output.text)).toEqual({ pay: aiTranslation("Pay now") });
    },
    TEST_TIMEOUT_MS,
  );
});

describe("a CSV that Excel saved in Windows-1252", () => {
  useE2eBrowser();

  const CSV = "menu.csv";
  const SOURCE_ROWS = [
    ["key", "value"],
    ["dessert", "Crème brûlée"],
    ["pay", "Pay now"],
  ];
  const SOURCE_STRINGS = { dessert: "Crème brûlée", pay: "Pay now" };
  const sourceTexts = async (projectId: string) =>
    Object.fromEntries(
      Object.entries(await readFileStrings(projectId, CSV)).map(([key, { sourceText }]) => [
        key,
        sourceText,
      ]),
    );
  const utf8Csv = withByteOrderMark(
    windowsLines(`${SOURCE_ROWS.map((row) => row.join(",")).join("\n")}\n`),
  );

  // @journey files.format.encoding.refused
  it(
    "is refused as a source file with the reason, until it is saved as UTF-8",
    async () => {
      const { page, project, projectId } = await provisionProject();
      await uploadFileInBrowser(page, project, upload(CSV, windows1252Csv(SOURCE_ROWS)));

      const badge = fileRow(page, CSV).getByText(
        uiText(projectFilesTreeMessages.extractionFailed),
        { exact: true },
      );
      await badge.waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      const error = await readIngestError(projectId, CSV);
      expect(error).toContain(NOT_UTF8_REASON);
      await fileRow(page, CSV)
        .getByTitle(uiText(projectFilesTreeMessages.extractionFailedTitle, { error: error! }), {
          exact: true,
        })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // Not even the string without an accent, so nobody translates half of a file.
      expect(await readFileStrings(projectId, CSV)).toEqual({});

      await uploadFileInBrowser(page, project, upload(CSV, utf8Csv));
      await vi.waitFor(async () => {
        expect(await sourceTexts(projectId)).toEqual(SOURCE_STRINGS);
      }, BACKGROUND_WORK);
      await badge.waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.encoding.refused
  it(
    "is refused as a file of translations with the reason, and changes none",
    async () => {
      const { page, project, projectId } = await provisionProject();
      await uploadFileInBrowser(page, project, upload(CSV, utf8Csv));
      await vi.waitFor(async () => {
        expect(await sourceTexts(projectId)).toEqual(SOURCE_STRINGS);
      }, BACKGROUND_WORK);
      await seedTranslations(project, FRENCH, { pay: { text: "Régler", status: "needs_review" } });
      const before = await readTranslations(projectId, FRENCH);

      await chooseFileAction(page, CSV, projectFileTreeContextMenuMessages.importTranslations);
      const dialog = page.getByRole("dialog", {
        name: uiText(importTranslationsDialogMessages.title),
      });
      await dialog.waitFor({ state: "visible" });
      const filename = `${FRENCH}.csv`;
      await dialog.locator('input[type="file"]:not([webkitdirectory])').setInputFiles({
        name: filename,
        mimeType: "text/csv",
        buffer: windows1252Csv([
          ["key", "value"],
          ["dessert", "Crème brûlée"],
          ["pay", "Payer"],
        ]),
      });
      await dialog
        .getByRole("listitem")
        .filter({ hasText: filename })
        .waitFor({ state: "visible" });
      await dialog
        .getByRole("button", {
          name: uiText(importTranslationsDialogMessages.importFiles, { count: 1 }),
        })
        .click();

      const results = page.getByRole("dialog", {
        name: uiText(importTranslationsDialogMessages.resultsTitleFailed),
      });
      await results.waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      await results
        .getByText(uiText(importTranslationsDialogMessages.failedNotUtf8))
        .waitFor({ state: "visible" });
      expect(await readTranslations(projectId, FRENCH)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("a file name with accents, spaces or Japanese characters", () => {
  useE2eBrowser();

  // @journey files.format.encoding
  it(
    "stays the same in the list, the download and the zip",
    async () => {
      const { page, project, projectId } = await provisionProject();
      const files = [
        { name: "Crème brûlée.json", french: "Crème brûlée-fr-FR.json" },
        { name: "my shop page.json", french: "my shop page-fr-FR.json" },
        { name: "日本語の設定.json", french: "日本語の設定-fr-FR.json" },
      ] as const;
      const content = (index: number, text: string) => `{\n  "title${index}": "${text}"\n}\n`;

      await gotoFilesPage(page, project);
      await pickUploadFiles(
        page,
        files.map(({ name }, index) => upload(name, content(index, `Page ${index}`))),
      );
      // This also waits for a row with each name in the list.
      await uploadPickedFiles(
        page,
        files.map(({ name }) => name),
      );
      for (const [index, { name }] of files.entries()) {
        await vi.waitFor(async () => {
          expect(await readFileStrings(projectId, name)).toMatchObject({
            [`title${index}`]: { sourceText: `Page ${index}` },
          });
        }, BACKGROUND_WORK);
        // The row cuts a long name in the middle, but its label has all of it.
        expect(await fileRow(page, name).getAttribute("aria-label")).toContain(name);
      }
      await seedTranslations(
        project,
        FRENCH,
        Object.fromEntries(
          files.map((_, index) => [`title${index}`, { text: `Été ${index}`, status: "approved" }]),
        ),
      );

      for (const [index, { name, french }] of files.entries()) {
        const download = await downloadApprovedTranslations(page, name, FRENCH);
        expect(download.filename).toBe(french);
        expectBytes(download.content, Buffer.from(content(index, `Été ${index}`)));
      }

      const [first, ...others] = files.map(({ name }) => name);
      const zip = await downloadZip(page, project, {
        sourcePaths: [first!, ...others],
        locale: FRENCH,
      });
      expect(Object.keys(zip.files).sort()).toEqual(
        files.map(({ name }) => `${FRENCH}/${name}`).sort(),
      );
      for (const [index, { name }] of files.entries()) {
        expectBytes(zip.files[`${FRENCH}/${name}`]!, Buffer.from(content(index, `Été ${index}`)));
      }
    },
    TEST_TIMEOUT_MS,
  );
});

/** Fails unless the bytes are equal. Compared as Latin-1, which shows each byte in a failure. */
function expectBytes(actual: Buffer, expected: Buffer) {
  expect(actual.toString("latin1")).toBe(expected.toString("latin1"));
}
