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
 * Jobs on Excel workbooks that hold several languages: each language goes into its own column, in the
 * job's file, in the project and in the download, and no other cell changes.
 *
 * Two programs write these files: the CLI in the sandbox writes a job's output, and the web app writes
 * Download translations. Excel files never run on the queued pipeline, whatever the workspace's flag.
 */
import { and, desc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";
import JSZip from "jszip";
import * as XLSX from "xlsx";

import { createJobDialogMessages } from "@/packages/jobs/creating-jobs/new-job-dialog.messages";
import { translateFileDialogMessages } from "@/packages/files/translating-files/translate-file-dialog.messages";
import { columnLetters } from "@/packages/files/changing-files/import-filters-draft";
import { importFiltersDialogMessages as importMessages } from "@/packages/files/changing-files/import-filters-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/packages/files/browsing-files/project-file-tree-context-menu.messages";
import { db, schema } from "@/lib/database/client";
import {
  excelTargetColumnMissingMessage,
  formatJobFailureReason,
} from "@/lib/projects/jobs/job-failure-details";
import { withXlsxHeadersFooters } from "@/lib/translation/xlsx/xlsx-workbook.fixture";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  SAVED,
} from "../helpers/content-editor-fixture";
import {
  addTargetColumn,
  openFileSetting,
  readFileSettings,
  readFileStrings,
  readVisibleSourceTexts,
  saveFileSetting,
  saveSettingButton,
} from "../helpers/file-settings";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { openCreateJobDialog, submitCreateJob } from "../helpers/job-template-fixture";
import {
  chooseFileAction,
  downloadApprovedTranslations,
  openFilesPage,
  translateFileInBrowser,
  uploadFileInBrowser,
} from "../helpers/project-files";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiJson,
  publicApiRequest,
} from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

/** Imports, jobs and downloads in each test, and most of them wait for background work. */
const TEST_TIMEOUT_MS = 480_000;
const UI_TIMEOUT_MS = 30_000;
const JOB_WORK = { ...BACKGROUND_WORK, timeout: 180_000 };
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const SHEET = "Copy";
const LOCALES = ["fr-FR", "de-DE"] as const;

type Locale = (typeof LOCALES)[number];
type Cell = string | number;
type JobOutcome = {
  code?: string;
  message?: string;
  outputFiles?: Array<{ fileId: string; locale: string; filename: string }>;
  failedLocales?: string[];
};

function workbook(rows: Cell[][], merges: string[] = []): Buffer {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!merges"] = merges.map((range) => XLSX.utils.decode_range(range));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, SHEET);
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** Every cell of a workbook that must hold the one sheet, and its merged ranges. */
function readWorkbook(content: Buffer) {
  const book = XLSX.read(content, { type: "buffer" });
  expect(book.SheetNames).toEqual([SHEET]);
  const sheet = book.Sheets[SHEET]!;
  return {
    rows: XLSX.utils.sheet_to_json<Cell[]>(sheet, { header: 1, defval: "" }),
    merges: (sheet["!merges"] ?? []).map((range) => XLSX.utils.encode_range(range)),
  };
}

/** The page header and footer of the first sheet, as Excel stores them. */
async function readHeaderFooter(content: Buffer) {
  const zip = await JSZip.loadAsync(content);
  const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  const field = (name: string) =>
    new RegExp(`<${name}[^>]*>([^<]*)</${name}>`)
      .exec(xml)?.[1]
      ?.replaceAll("&quot;", '"')
      .replaceAll("&amp;", "&");
  return { header: field("oddHeader"), footer: field("oddFooter") };
}

/** The uploaded rows with one column filled in, from `firstRow` down. */
function withColumn(rows: Cell[][], column: number, texts: string[], firstRow = 0): Cell[][] {
  return rows.map((row, index) =>
    index < firstRow ? row : row.with(column, texts[index - firstRow]!),
  );
}

/** What the AI mock answers. */
function mockTranslation(locale: Locale, source: string) {
  return source.includes("MOCK_AI_KEEP") ? source : `[${locale}] ${source}`;
}

async function signInWithProject(name: string) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { secret } = await createApiKey(page, identity);
  const project = await provisionNativeProjectFixture(identity, name, {
    targetLocales: [...LOCALES],
  });
  return { page, secret, project };
}

async function uploadWorkbook(
  page: Page,
  project: NativeProjectFixture,
  path: string,
  content: Buffer,
) {
  await uploadFileInBrowser(page, project, { name: path, mimeType: XLSX_TYPE, content });
}

/** Waits until the file's strings are exactly these source texts, in file order. */
async function waitForSourceTexts(projectId: string, path: string, texts: string[]) {
  await vi.waitFor(async () => {
    expect(await readVisibleSourceTexts(projectId, path)).toEqual(texts);
  }, BACKGROUND_WORK);
}

/** Maps the columns of a sheet that starts with data, counted from 0. */
async function mapHeaderlessColumns(
  page: Page,
  project: NativeProjectFixture,
  path: string,
  columns: { source: number; context: number; targets: Partial<Record<Locale, number>> },
) {
  const dialog = await openFileSetting(page, project, path, "importFilters");
  const field = (label: Parameters<typeof uiText>[0]) =>
    dialog.getByRole("textbox", { name: uiText(label), exact: true });
  await dialog.getByRole("checkbox", { name: uiText(importMessages.excelHeaderHint) }).uncheck();
  await field(importMessages.excelSourceLabel).fill(columnLetters(columns.source));
  await field(importMessages.excelContextLabel).fill(columnLetters(columns.context));
  for (const [locale, column] of Object.entries(columns.targets)) {
    await addTargetColumn(dialog, locale, columnLetters(column));
  }
  await saveFileSetting(dialog, "importFilters");
  expect((await readFileSettings(project.projectId, path)).importSettings.excel).toMatchObject({
    firstLineContainsHeader: false,
    columns,
  });
}

/** The strings of the file that the editor shows, with their translation into one language. */
async function readVisibleStrings(projectId: string, path: string, locale: Locale) {
  const strings = Object.entries(await readFileStrings(projectId, path, locale));
  return strings
    .filter(([, string]) => !string.isHidden)
    .map(([key, string]) => ({ key, ...string }));
}

async function readJobIds(projectId: string) {
  const jobs = await db
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId))
    .orderBy(desc(schema.jobs.createdAt));
  return jobs.map(({ id }) => id);
}

/** How a job ended. */
async function waitForJob(jobId: string) {
  return vi.waitFor(async () => {
    const [job] = await db
      .select({
        status: schema.jobs.status,
        lastError: schema.jobs.lastError,
        outcome: schema.jobs.outcomePayload,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, jobId));
    expect(["queued", "running"]).not.toContain(job!.status);
    return { ...job!, outcome: (job!.outcome ?? {}) as JobOutcome };
  }, JOB_WORK);
}

/** Has the agent translate the file into every project language, on the Files page. */
async function translateWorkbook(page: Page, project: NativeProjectFixture, path: string) {
  const before = await readJobIds(project.projectId);
  await translateFileInBrowser(page, project, path);
  const created = (await readJobIds(project.projectId)).filter((id) => !before.includes(id));
  expect(created).toHaveLength(1);
  const job = await waitForJob(created[0]!);
  expect(job).toMatchObject({ status: "succeeded", lastError: null });
  expect(job.outcome.failedLocales).toBeUndefined();
  expect(job.outcome.outputFiles?.map(({ locale }) => locale).sort()).toEqual([...LOCALES].sort());
  return job.outcome;
}

async function downloadOutput(secret: string, outcome: JobOutcome, locale: Locale) {
  const output = outcome.outputFiles?.find((file) => file.locale === locale);
  expect(output, `an output file for ${locale}`).toBeDefined();
  const response = await publicApiRequest(secret, `/v1/files/${output!.fileId}/download`);
  expect(response.status).toBe(200);
  return Buffer.from(await response.arrayBuffer());
}

/** Approves every string of the file open in the editor, from top to bottom. */
async function approveAll(page: Page, projectId: string, path: string, locale: Locale) {
  const rows = page.locator("[data-segment-row]");
  const { length } = await readVisibleStrings(projectId, path, locale);
  expect(await rows.count()).toBe(length);
  for (let index = 0; index < length; index += 1) {
    await approveTranslation(rows.nth(index));
    await vi.waitFor(async () => {
      const strings = await readVisibleStrings(projectId, path, locale);
      expect(strings.filter(({ status }) => status === "approved")).toHaveLength(index + 1);
    }, SAVED);
  }
}

/**
 * Checks one language of a finished job in every place it shows: the job's file, the project, the
 * editor and, once approved, the file from Download translations. `rows` is the whole sheet as it
 * must be, and `shown` a source text that is not in the first row of the editor.
 */
async function expectLanguageEverywhere(
  page: Page,
  project: NativeProjectFixture,
  input: {
    secret: string;
    outcome: JobOutcome;
    path: string;
    locale: Locale;
    sources: string[];
    rows: Cell[][];
    merges?: string[];
    shown: string;
  },
) {
  const { path, locale, sources, rows, merges = [], shown } = input;
  const output = await downloadOutput(input.secret, input.outcome, locale);
  expect(readWorkbook(output), `${locale} job output`).toEqual({ rows, merges });

  const translations = sources.map((source) => mockTranslation(locale, source));
  const strings = await readVisibleStrings(project.projectId, path, locale);
  expect(strings.map(({ text }) => text)).toEqual(translations);
  expect(new Set(strings.map(({ status }) => status))).toEqual(new Set(["needs_review"]));

  await openContentEditor(page, project, path, undefined, locale);
  await editorRow(page, shown)
    .filter({ hasText: mockTranslation(locale, shown) })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await approveAll(page, project.projectId, path, locale);
  const approved = await readVisibleStrings(project.projectId, path, locale);
  expect(approved.map(({ text }) => text)).toEqual(translations);

  await openFilesPage(page, project, path);
  const { content } = await downloadApprovedTranslations(page, path, locale);
  expect(readWorkbook(content), `${locale} download`).toEqual({ rows, merges });
}

/** The dialog stays open, the page says why, and the project still has no job. */
async function expectJobRefused(
  page: Page,
  project: NativeProjectFixture,
  dialog: Locator,
  reason: string,
) {
  await expectFailure(page, reason);
  expect(await dialog.isVisible()).toBe(true);
  expect(await readJobIds(project.projectId)).toEqual([]);
}

describe("jobs on a multilingual workbook", () => {
  useE2eBrowser();

  // @journey files.format.excel
  it(
    "fills each language's own column of a sheet with no header row, from the first row",
    async () => {
      const { page, secret, project } = await signInWithProject("Headerless workbook E2E");
      const { projectId } = project;
      await db
        .update(schema.projects)
        .set({ placeholderPatterns: ["⟦[A-Z0-9]+⟧"] })
        .where(eq(schema.projects.id, projectId));
      const path = "app-copy.xlsx";
      // Source, French, German, Spanish and a note. The job does not translate into Spanish.
      const rows: Cell[][] = [
        ["Welcome back", "", "", "Hola de nuevo", "Greeting on the home page"],
        ["You paid ⟦AMOUNT1⟧", "", "", "", "Line on the receipt"],
        ["Lumora {plan} MOCK_AI_KEEP", "", "", "Lumora {plan}", "Product name"],
        ["Open the garden map", "", "", "", "Menu item"],
      ];
      const sources = rows.map((row) => String(row[0]));
      await uploadWorkbook(page, project, path, workbook(rows));
      await mapHeaderlessColumns(page, project, path, {
        source: 0,
        context: 4,
        targets: { "fr-FR": 1, "de-DE": 2 },
      });
      await waitForSourceTexts(projectId, path, sources);
      const strings = await readVisibleStrings(projectId, path, "fr-FR");
      for (const [index, { context }] of strings.entries()) {
        expect(context).toContain(rows[index]![4]);
      }

      const outcome = await translateWorkbook(page, project, path);
      for (const [index, locale] of LOCALES.entries()) {
        await expectLanguageEverywhere(page, project, {
          secret,
          outcome,
          path,
          locale,
          sources,
          rows: withColumn(
            rows,
            index + 1,
            sources.map((source) => mockTranslation(locale, source)),
          ),
          shown: "Open the garden map",
        });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.excel
  it(
    "finds the columns by their header, and gives a merged description to every row under it",
    async () => {
      const { page, secret, project } = await signInWithProject("Header workbook E2E");
      const { projectId } = project;
      const path = "store-copy.xlsx";
      const description = "Buttons on the start page";
      const merges = ["B2:B4"];
      const rows: Cell[][] = [
        ["Key", "Description", "Max length", "en-US", "fr-FR", "de-DE", "es-ES"],
        ["start.open", description, 40, "Open the shop", "", "", "Abrir la tienda"],
        ["start.help", "", 30, "Ask for help", "", "", ""],
        ["start.map", "", 60, "Find a shop near you", "", "", ""],
        [
          "order.done",
          "Shown after the order",
          50,
          "Your order is on its way",
          "",
          "",
          "En camino",
        ],
      ];
      const sources = rows.slice(1).map((row) => String(row[3]));
      await uploadWorkbook(page, project, path, workbook(rows, merges));
      await waitForSourceTexts(projectId, path, sources);
      const strings = await readFileStrings(projectId, path);
      expect(Object.entries(strings).map(([key, { maxLength }]) => [key, maxLength])).toEqual([
        ["start.open", 40],
        ["start.help", 30],
        ["start.map", 60],
        ["order.done", 50],
      ]);
      for (const key of ["start.open", "start.help", "start.map"]) {
        expect(strings[key]!.context, key).toContain(description);
      }
      expect(strings["order.done"]!.context).toContain("Shown after the order");
      expect(strings["order.done"]!.context).not.toContain(description);

      const outcome = await translateWorkbook(page, project, path);
      for (const [index, locale] of LOCALES.entries()) {
        await expectLanguageEverywhere(page, project, {
          secret,
          outcome,
          path,
          locale,
          sources,
          rows: withColumn(
            rows,
            index + 4,
            sources.map((source) => mockTranslation(locale, source)),
            1,
          ),
          merges,
          shown: "Your order is on its way",
        });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.excel
  it(
    "succeeds on a small sheet whose translations are all the same as their source",
    async () => {
      const { page, secret, project } = await signInWithProject("Product names E2E");
      const path = "product-names.xlsx";
      const rows: Cell[][] = [
        ["Key", "en-US", "fr-FR", "de-DE"],
        ["plan.basic", "Lumora Basic MOCK_AI_KEEP", "", ""],
        ["plan.count", "Lumora {count} MOCK_AI_KEEP", "", ""],
      ];
      const sources = rows.slice(1).map((row) => String(row[1]));
      await uploadWorkbook(page, project, path, workbook(rows));
      await waitForSourceTexts(project.projectId, path, sources);

      const outcome = await translateWorkbook(page, project, path);
      for (const [index, locale] of LOCALES.entries()) {
        const output = await downloadOutput(secret, outcome, locale);
        expect(readWorkbook(output).rows).toEqual(withColumn(rows, index + 2, sources, 1));
        const strings = await readVisibleStrings(project.projectId, path, locale);
        expect(strings.map(({ text }) => text)).toEqual(sources);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.excel.headers
  it(
    "translates page headers and footers once the import filters ask for it, and keeps their codes",
    async () => {
      const { page, secret, project } = await signInWithProject("Workbook headers E2E");
      const { projectId } = project;
      const path = "price-list.xlsx";
      const rows: Cell[][] = [
        ["Garden tools", 12],
        ["Delivery to your door", 5],
      ];
      const cellTexts = rows.map((row) => String(row[0]));
      const headerFooter = {
        header: '&L&"Arial,Bold"Spring price list&R&D',
        footer: "&CPrices include tax",
      };
      const content = Buffer.from(
        await withXlsxHeadersFooters(workbook(rows), {
          oddHeader: headerFooter.header,
          oddFooter: headerFooter.footer,
        }),
      );
      await uploadWorkbook(page, project, path, content);
      // Only the cells, so files already in a project get no new strings.
      await waitForSourceTexts(projectId, path, cellTexts);

      const dialog = await openFileSetting(page, project, path, "importFilters");
      await dialog
        .getByRole("checkbox", { name: uiText(importMessages.excelHeadersFootersHint) })
        .check();
      await saveFileSetting(dialog, "importFilters");
      const { importSettings } = await readFileSettings(projectId, path);
      expect(importSettings.excel).toMatchObject({ headersFooters: true });
      const sources = [...cellTexts, "Spring price list", "Prices include tax"];
      await waitForSourceTexts(projectId, path, sources);

      const outcome = await translateWorkbook(page, project, path);
      for (const locale of LOCALES) {
        const translate = (text: string) => mockTranslation(locale, text);
        const translatedRows = rows.map(([text, price]) => [translate(String(text)), price!]);
        const translatedHeaderFooter = {
          header: `&L&"Arial,Bold"${translate("Spring price list")}&R&D`,
          footer: `&C${translate("Prices include tax")}`,
        };
        const output = await downloadOutput(secret, outcome, locale);
        expect(readWorkbook(output).rows, `${locale} job output`).toEqual(translatedRows);
        expect(await readHeaderFooter(output)).toEqual(translatedHeaderFooter);

        await openContentEditor(page, project, path, undefined, locale);
        await editorRow(page, "Spring price list")
          .filter({ hasText: translate("Spring price list") })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await approveAll(page, projectId, path, locale);
        await openFilesPage(page, project, path);
        const download = await downloadApprovedTranslations(page, path, locale);
        expect(readWorkbook(download.content).rows, `${locale} download`).toEqual(translatedRows);
        expect(await readHeaderFooter(download.content)).toEqual(translatedHeaderFooter);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.excel.sheets
  it(
    "translates only the sheets that are ticked, and leaves the others as they are",
    async () => {
      const { page, secret, project } = await signInWithProject("Workbook sheets E2E");
      const { projectId } = project;
      const path = "catalogue.xlsx";
      const texts = { Products: "Garden bench", "Internal notes": "Ask the supplier first" };
      const build = (sheets: Record<string, string>) => {
        const book = XLSX.utils.book_new();
        for (const [name, text] of Object.entries(sheets)) {
          XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([[text]]), name);
        }
        return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
      };
      const readSheets = (content: Buffer) => {
        const book = XLSX.read(content, { type: "buffer" });
        return Object.fromEntries(book.SheetNames.map((name) => [name, book.Sheets[name]!.A1?.v]));
      };
      await uploadWorkbook(page, project, path, build(texts));
      await waitForSourceTexts(projectId, path, Object.values(texts));

      let dialog = await openFileSetting(page, project, path, "importFilters");
      const sheet = (name: string) => dialog.getByRole("checkbox", { name, exact: true });
      const allSheets = sheet(uiText(importMessages.excelSheetsAll));
      expect(await allSheets.isChecked()).toBe(true);
      // A file always keeps a sheet to translate.
      await allSheets.click();
      await saveSettingButton(dialog, "importFilters").click();
      await dialog
        .getByText(uiText(importMessages.noSheet))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await sheet("Products").check();
      await saveFileSetting(dialog, "importFilters");
      const { importSettings } = await readFileSettings(projectId, path);
      expect(importSettings.excel).toMatchObject({ skippedSheets: ["Internal notes"] });
      await waitForSourceTexts(projectId, path, [texts.Products]);

      const outcome = await translateWorkbook(page, project, path);
      for (const locale of LOCALES) {
        const translated = { ...texts, Products: mockTranslation(locale, texts.Products) };
        const output = await downloadOutput(secret, outcome, locale);
        expect(readSheets(output), `${locale} job output`).toEqual(translated);

        await openContentEditor(page, project, path, undefined, locale);
        await editorRow(page, texts.Products).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await approveAll(page, projectId, path, locale);
        await openFilesPage(page, project, path);
        const download = await downloadApprovedTranslations(page, path, locale);
        expect(readSheets(download.content), `${locale} download`).toEqual(translated);
      }

      // A sheet that is added later is translated, and the choice stays.
      const added = { ...texts, Deliveries: "Free delivery in May" };
      await uploadWorkbook(page, project, path, build(added));
      await waitForSourceTexts(projectId, path, [added.Products, added.Deliveries]);
      dialog = await openFileSetting(page, project, path, "importFilters");
      expect(await sheet("Deliveries").isChecked()).toBe(true);
      expect(await sheet("Internal notes").isChecked()).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.excel
  it(
    "names the language and the setting when a sheet with no header row has no column for it",
    async () => {
      const { page, secret, project } = await signInWithProject("Missing column E2E");
      const { projectId } = project;
      const path = "short-copy.xlsx";
      const rows: Cell[][] = [
        ["Save the recipe", "", "Button under a recipe"],
        ["Share it with a friend", "", "Link under a recipe"],
      ];
      const sources = rows.map((row) => String(row[0]));
      const reason = formatJobFailureReason(excelTargetColumnMissingMessage(["de-DE"]));
      await uploadWorkbook(page, project, path, workbook(rows));
      await mapHeaderlessColumns(page, project, path, {
        source: 0,
        context: 2,
        targets: { "fr-FR": 1 },
      });
      await waitForSourceTexts(projectId, path, sources);

      // The app makes no job, from the Files page or from the Jobs page.
      await openFilesPage(page, project, path);
      await chooseFileAction(page, path, projectFileTreeContextMenuMessages.translateWithAgent);
      const translateDialog = page.getByRole("dialog", {
        name: uiText(translateFileDialogMessages.title),
      });
      await translateDialog
        .getByRole("button", { name: uiText(translateFileDialogMessages.submit) })
        .click();
      await expectJobRefused(page, project, translateDialog, reason);

      const createDialog = await openCreateJobDialog(page, project, [path]);
      await createDialog
        .getByRole("textbox", { name: uiText(createJobDialogMessages.titleLabel), exact: true })
        .fill("Recipe copy");
      await submitCreateJob(createDialog);
      await expectJobRefused(page, project, createDialog, reason);

      // The API takes the job, and the job says why it failed.
      const [source] = await db
        .select({ fileId: schema.repositorySourceFileVersions.storedFileId })
        .from(schema.repositorySourceFileVersions)
        .where(
          and(
            eq(schema.repositorySourceFileVersions.projectId, projectId),
            eq(schema.repositorySourceFileVersions.sourcePath, path),
          ),
        )
        .orderBy(desc(schema.repositorySourceFileVersions.createdAt))
        .limit(1);
      const startApiJob = async (targetLocales: Locale[]) => {
        const { job } = await publicApiJson<{ job: { id: string } }>(secret, "/v1/jobs", 201, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "file",
            projectId,
            fileInput: {
              sourceFileId: source!.fileId,
              fileFormat: "xlsx",
              sourceLocale: "en-US",
              targetLocales,
            },
          }),
        });
        return job.id;
      };
      const germanJobId = await startApiJob(["de-DE"]);
      expect((await waitForJob(germanJobId)).status).toBe("failed");
      const { job: failed } = await publicApiJson<{
        job: { status: string; lastError: string | null };
      }>(secret, `/v1/jobs/${germanJobId}`);
      expect(failed.status).toBe("failed");
      expect(formatJobFailureReason(failed.lastError ?? "")).toBe(reason);

      // French has its column, so a job for both still finishes French and names German.
      const { status, outcome } = await waitForJob(await startApiJob([...LOCALES]));
      expect(status).toBe("succeeded");
      expect(outcome).toMatchObject({
        code: "excel_target_column_missing",
        failedLocales: ["de-DE"],
      });
      expect(formatJobFailureReason(outcome.message ?? "")).toBe(reason);
      expect(outcome.outputFiles?.map(({ locale }) => locale)).toEqual(["fr-FR"]);
      const french = sources.map((text) => mockTranslation("fr-FR", text));
      expect(readWorkbook(await downloadOutput(secret, outcome, "fr-FR")).rows).toEqual(
        withColumn(rows, 1, french),
      );
      const textsIn = async (locale: Locale) =>
        (await readVisibleStrings(projectId, path, locale)).map(({ text }) => text);
      expect(await textsIn("fr-FR")).toEqual(french);
      expect(await textsIn("de-DE")).toEqual([null, null]);
      expect(await readVisibleSourceTexts(projectId, path)).toEqual(sources);
    },
    TEST_TIMEOUT_MS,
  );
});
