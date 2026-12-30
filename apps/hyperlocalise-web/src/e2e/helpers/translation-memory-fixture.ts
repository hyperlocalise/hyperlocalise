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
import { asc, eq, inArray } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { memoryHeaderMessages } from "@/packages/memories/viewing-memories/memory-header.messages";
import { memoryEntriesViewMessages } from "@/packages/memories/browsing-entries/memory-entries-view.messages";
import { exportSelectedEntriesDialogMessages } from "@/packages/memories/exporting-entries/export-selected-entries-dialog.messages";
import { exportFieldsMessages } from "@/packages/memories/exporting-entries/choosing-details/export-fields.messages";
import { exportMemoryDialogMessages } from "@/packages/memories/exporting-entries/export-memory-dialog.messages";
import { importMemoryDialogMessages } from "@/packages/memories/importing-entries/import-memory-dialog.messages";
import { memoryImportOptionsFieldsMessages } from "@/packages/memories/importing-entries/memory-import-options-fields.messages";
import { alignFilesPageMessages } from "@/packages/memories/aligning-files/align-files-page.messages";
import { memoryImportReportMessages } from "@/packages/memories/reviewing-imports/memory-import-report.messages";
import { memoryImportReviewMessages } from "@/packages/memories/reviewing-imports/memory-import-review.messages";
import { db, schema } from "@/lib/database/client";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

import { organizationPath } from "../constants";
import { dismissUpdateAnnouncer, openPage } from "../fixtures/browser";
import { captureGoSvcAuth, type GoSvcAuth } from "./glossary-access-fixture";
import { downloadWith, parseCsv, type UploadFile } from "./glossary-interchange-fixture";
import { chooseMenuItem, IMPORT_WORK, waitForMemoryImport, waitForPathId } from "./library-fixture";
import { uiText } from "./ui-text";

const pageMessages = memoryHeaderMessages;
const explorerMessages = memoryEntriesViewMessages;

const UI_TIMEOUT_MS = 30_000;

export type MemoryFormat = "tmx" | "xliff" | "xlsx" | "csv";
export type EntryReviewStatus = "approved" | "pending" | "rejected";

const FORMAT_LABELS = {
  tmx: exportFieldsMessages.exportFormatTmx,
  xliff: exportFieldsMessages.exportFormatXliff,
  xlsx: exportFieldsMessages.exportFormatXlsx,
  csv: exportFieldsMessages.exportFormatCsv,
} as const;

/** One entry as a file or the database holds it. A field the entry does not have is empty. */
export type MemoryUnit = {
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
  reviewStatus: string;
  externalKey: string;
  stringKey: string;
  context: string;
  project: string;
};

/** An entry to seed: approved, from English to French, unless it says otherwise. */
export type SeedEntry = {
  sourceText: string;
  targetText: string;
  sourceLocale?: string;
  targetLocale?: string;
  reviewStatus?: EntryReviewStatus;
  externalKey?: string;
  stringKey?: string;
  context?: string;
  /** The project whose string the entry came from. */
  projectId?: string;
  /** What wrote the entry, such as `approved_job`. By hand when left out. */
  provenance?: string;
};

// ---------------------------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------------------------

/** Adds entries to a memory and returns their ids, in the same order. */
export async function seedEntries(memoryId: string, entries: readonly SeedEntry[]) {
  const rows = await db
    .insert(schema.memoryEntries)
    .values(
      entries.map((entry) => ({
        memoryId,
        sourceLocale: entry.sourceLocale ?? "en-US",
        targetLocale: entry.targetLocale ?? "fr-FR",
        sourceText: entry.sourceText,
        normalizedSourceText: normalizeTranslationMemorySourceText(entry.sourceText),
        targetText: entry.targetText,
        reviewStatus: entry.reviewStatus ?? "approved",
        externalKey: entry.externalKey,
        ...(entry.provenance ? { provenance: entry.provenance } : {}),
        metadata: {
          ...(entry.stringKey ? { segmentKey: entry.stringKey } : {}),
          ...(entry.context ? { context: entry.context } : {}),
          ...(entry.projectId ? { projectId: entry.projectId } : {}),
        },
      })),
    )
    .returning({ id: schema.memoryEntries.id });
  return rows.map(({ id }) => id);
}

/** Orders units the same way however they were read, to compare a file with the database. */
export function sortUnits(units: readonly MemoryUnit[]) {
  const key = (unit: MemoryUnit) =>
    [unit.targetLocale, unit.sourceText, unit.context, unit.targetText].join("\u0000");
  return units.toSorted((left, right) => (key(left) < key(right) ? -1 : 1));
}

/** Every entry of a memory, sorted. `project` is the name of the project it came from. */
export async function readMemoryContent(memoryId: string): Promise<MemoryUnit[]> {
  const entries = await db
    .select()
    .from(schema.memoryEntries)
    .where(eq(schema.memoryEntries.memoryId, memoryId));
  const text = (entry: (typeof entries)[number], field: string) => {
    const value = entry.metadata[field];
    return typeof value === "string" ? value : "";
  };
  const projectIds = [...new Set(entries.map((entry) => text(entry, "projectId")).filter(Boolean))];
  const projects =
    projectIds.length === 0
      ? []
      : await db
          .select({ id: schema.projects.id, name: schema.projects.name })
          .from(schema.projects)
          .where(inArray(schema.projects.id, projectIds));
  const names = new Map(projects.map(({ id, name }) => [id, name]));
  return sortUnits(
    entries.map((entry) => ({
      sourceLocale: entry.sourceLocale,
      targetLocale: entry.targetLocale,
      sourceText: entry.sourceText,
      targetText: entry.targetText,
      reviewStatus: entry.reviewStatus,
      externalKey: entry.externalKey ?? "",
      stringKey: text(entry, "segmentKey"),
      context: text(entry, "context"),
      // An imported entry keeps the name the file gave.
      project: names.get(text(entry, "projectId")) ?? text(entry, "externalProject"),
    })),
  );
}

/**
 * Every column of a memory's entries, by entry id. Two equal snapshots mean nothing was written,
 * not even a timestamp.
 */
export async function snapshotEntries(memoryId: string) {
  const entries = await db
    .select()
    .from(schema.memoryEntries)
    .where(eq(schema.memoryEntries.memoryId, memoryId))
    .orderBy(asc(schema.memoryEntries.id));
  return Object.fromEntries(entries.map((entry) => [entry.id, entry]));
}

/** What an import or export recorded about itself. */
export async function readAttempt(attemptId: string) {
  const [attempt] = await db
    .select()
    .from(schema.memoryImportAttempts)
    .where(eq(schema.memoryImportAttempts.id, attemptId));
  if (!attempt) {
    throw new Error(`Translation memory import or export ${attemptId} not found`);
  }
  return attempt;
}

/** How many imports and exports were started on a memory. */
export async function countAttempts(memoryId: string) {
  return db.$count(schema.memoryImportAttempts, eq(schema.memoryImportAttempts.memoryId, memoryId));
}

/** The problems an import reported, as `severity code`, sorted. */
export async function readDiagnostics(attemptId: string) {
  const rows = await db
    .select({
      severity: schema.memoryImportAttemptDiagnostics.severity,
      code: schema.memoryImportAttemptDiagnostics.code,
    })
    .from(schema.memoryImportAttemptDiagnostics)
    .where(eq(schema.memoryImportAttemptDiagnostics.attemptId, attemptId));
  return rows.map(({ severity, code }) => `${severity} ${code}`).sort();
}

// ---------------------------------------------------------------------------------------------
// The memory page
// ---------------------------------------------------------------------------------------------

export function memoryPath(organizationSlug: string, memoryId: string, query = "") {
  return organizationPath(organizationSlug, `/translation-memories/${memoryId}${query}`);
}

/**
 * Opens a memory's page and returns the bearer token it sent to go-svc, for requests the page does
 * not make.
 */
export async function openMemoryPage(
  page: Page,
  organizationSlug: string,
  memoryId: string,
): Promise<GoSvcAuth> {
  const auth = await captureGoSvcAuth(page, new RegExp(`/translation-memories/${memoryId}$`), () =>
    openPage(page, memoryPath(organizationSlug, memoryId), "page-translation-memory"),
  );
  await dismissUpdateAnnouncer(page, 1_000);
  return auth;
}

/** The button that opens the memory's menu: import, export, clean up and delete. */
export function memoryMenuButton(page: Page) {
  return page.getByRole("button", { name: uiText(pageMessages.moreActions) });
}

/** The box under a field's label. */
export function textField(scope: Locator, label: string) {
  return scope.getByRole("textbox", { name: label, exact: true });
}

/** Picks a language, by its code, in a language select. Options show outside the scope. */
export async function chooseLocale(scope: Page | Locator, label: string, locale: string) {
  const select = scope.getByRole("combobox", { name: label, exact: true });
  await select.click({ timeout: UI_TIMEOUT_MS });
  const page = "page" in scope ? scope.page() : scope;
  const option = page.getByRole("option").filter({ hasText: locale });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** The checkbox of an entry in the list. Only people who can review or delete have it. */
export function entryCheckbox(page: Page, sourceText: string) {
  return page.getByRole("checkbox", {
    name: uiText(explorerMessages.selectEntryAria, { sourceText }),
    exact: true,
  });
}

/** The source text of an entry in the list, which is a button that opens its details. */
export function entryButton(page: Page, sourceText: string) {
  // The page can have another button with the same words, such as Save changes in a dialog.
  return page
    .locator("[data-entry-id]")
    .and(page.getByRole("button", { name: sourceText, exact: true }));
}

/** An entry in the list, with its translation. */
export function entryRow(page: Page, sourceText: string) {
  return page.getByRole("row").filter({ has: entryButton(page, sourceText) });
}

// ---------------------------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------------------------

/** Opens the export dialog from the memory's menu and picks a format. */
export async function openExportDialog(
  page: Page,
  organizationSlug: string,
  memoryId: string,
  format: MemoryFormat,
) {
  await openMemoryPage(page, organizationSlug, memoryId);
  await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.exportAction));
  const dialog = page.getByRole("dialog", { name: uiText(exportMemoryDialogMessages.exportTitle) });
  await dialog.waitFor({ state: "visible" });
  await chooseOption(
    dialog,
    uiText(exportFieldsMessages.exportFormatLabel),
    uiText(FORMAT_LABELS[format]),
  );
  return dialog;
}

/** Picks a value in one of the rows of an export dialog. */
async function chooseOption(dialog: Locator, label: string, option: string) {
  const page = dialog.page();
  const select = dialog.getByRole("combobox", { name: label, exact: true });
  await select.click();
  // Some options have a line below them that explains them.
  const row = page.getByRole("option").filter({ has: page.getByText(option, { exact: true }) });
  await row.click();
  await row.waitFor({ state: "hidden" });
}

/** Presses one of the buttons that stand side by side for an import option. */
async function pressOption(scope: Locator, label: string, option: string) {
  const choice = scope
    .getByRole("radiogroup", { name: label, exact: true })
    .getByRole("radio", { name: option, exact: true });
  await choice.click();
  await expect.poll(() => choice.getAttribute("aria-checked")).toBe("true");
}

/** A field of an export dialog that says its name before its value, such as "Include: Keys". */
export function exportField(dialog: Locator, name: string) {
  return dialog.getByRole("button", { name: `${name}:` });
}

/** Adds the project names, the only detail that is off at first. */
async function includeProjectNames(dialog: Locator) {
  const include = exportField(dialog, uiText(exportFieldsMessages.exportMetadataLabel));
  await include.click();
  const project = dialog
    .page()
    .getByRole("menuitemcheckbox", { name: uiText(exportFieldsMessages.exportMetadataProject) });
  await project.click();
  await vi.waitFor(async () => expect(await project.getAttribute("aria-checked")).toBe("true"));
  // The list stays open for more, and Escape closes only the list.
  await project.press("Escape");
  await project.waitFor({ state: "hidden" });
}

/** Picks a locale of an export by its code. */
async function chooseExportLocale(dialog: Locator, name: string, locale: string) {
  await exportField(dialog, name).click();
  const option = dialog.page().getByRole("option").filter({ hasText: locale });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/**
 * Exports a memory from its page, with the project names, and downloads the file from the report.
 * It exports every language, or the pair given here. The dialog starts on **Approved only**.
 */
export async function exportMemory(
  page: Page,
  organizationSlug: string,
  memoryId: string,
  options: {
    format: MemoryFormat;
    reviewStatus?: "approved" | "all";
    pair?: { sourceLocale: string; targetLocale: string };
  },
) {
  const dialog = await openExportDialog(page, organizationSlug, memoryId, options.format);
  if (options.reviewStatus === "all") {
    await chooseOption(
      dialog,
      uiText(exportMemoryDialogMessages.exportReviewStatusLabel),
      uiText(exportMemoryDialogMessages.exportReviewStatusAll),
    );
  }
  await includeProjectNames(dialog);
  if (options.pair) {
    const { sourceLocale, targetLocale } = options.pair;
    await chooseExportLocale(
      dialog,
      uiText(exportMemoryDialogMessages.sourceLocaleLabel),
      sourceLocale,
    );
    // It shows once the source is one locale instead of all of them.
    await chooseExportLocale(
      dialog,
      uiText(exportMemoryDialogMessages.targetLocaleLabel),
      targetLocale,
    );
  }
  await dialog
    .getByRole("button", { name: uiText(exportMemoryDialogMessages.exportDownload), exact: true })
    .click();
  const attemptId = await waitForReport(page);
  expect(await waitForMemoryImport(attemptId, ["completed", "failed"])).toEqual({
    status: "completed",
    failureCode: null,
  });
  const file = await downloadWith(
    page,
    page.getByRole("button", {
      name: uiText(memoryImportReportMessages.downloadExport),
      exact: true,
    }),
  );
  return { attemptId, ...file };
}

/** Exports from the open dialog for selected entries, with the project names, and downloads the file. */
export async function downloadSelection(page: Page, format: MemoryFormat, count: number) {
  const dialog = page.getByRole("dialog", {
    name: uiText(exportSelectedEntriesDialogMessages.title),
    exact: true,
  });
  await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await chooseOption(
    dialog,
    uiText(exportFieldsMessages.exportFormatLabel),
    uiText(FORMAT_LABELS[format]),
  );
  await includeProjectNames(dialog);
  // The download starts by itself, once the worker has made the file.
  const file = await downloadWith(
    page,
    dialog.getByRole("button", {
      name: uiText(exportSelectedEntriesDialogMessages.submit, { count }),
      exact: true,
    }),
  );
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
  return sortUnits(await readExportedFile(page, format, file.body));
}

/** Waits for the report page of an import or export, and returns its id. */
async function waitForReport(page: Page) {
  const attemptId = await waitForPathId(page, /\/translation-memories\/[^/]+\/imports\/[^/]+$/);
  await page
    .getByTestId("page-translation-memory-import")
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return attemptId;
}

// ---------------------------------------------------------------------------------------------
// Reading an exported file
// ---------------------------------------------------------------------------------------------

/**
 * A text with an inline code (a tag of the source file), as entries store it and as a person reads
 * it in a file: `{NAME}` in a table, and a `<ph>` element with that text in TMX and XLIFF.
 */
export const INLINE_CODE = {
  stored: "\u001eHLMDPH_8E6DFE8F53EA_0\u001f",
  readable: "{HLMDPH_8E6DFE8F53EA_0}",
};

/** Units as a file shows them, with readable inline codes. */
export function asWritten(units: readonly MemoryUnit[]) {
  const readable = (text: string) => text.replaceAll(INLINE_CODE.stored, INLINE_CODE.readable);
  return units.map((unit) => ({
    ...unit,
    sourceText: readable(unit.sourceText),
    targetText: readable(unit.targetText),
  }));
}

function tableUnits(rows: string[][]): MemoryUnit[] {
  const [header = [], ...body] = rows;
  return body.map((cells) => {
    const cell = (column: string) => {
      const index = header.indexOf(column);
      if (index === -1) {
        throw new Error(`The file has no ${column} column: ${header.join(", ")}`);
      }
      return String(cells[index] ?? "");
    };
    return {
      sourceLocale: cell("source_locale"),
      targetLocale: cell("target_locale"),
      sourceText: cell("source_text"),
      targetText: cell("target_text"),
      reviewStatus: cell("review_status"),
      externalKey: cell("external_key"),
      stringKey: cell("string_key"),
      context: cell("context"),
      project: cell("project"),
    };
  });
}

/** Reads TMX and XLIFF with the browser's own XML parser. Fails on a file that is not valid XML. */
async function xmlUnits(page: Page, format: "tmx" | "xliff", xml: string): Promise<MemoryUnit[]> {
  return page.evaluate(
    ({ xml, format }) => {
      const document = new DOMParser().parseFromString(xml, "application/xml");
      const broken = document.querySelector("parsererror");
      if (broken) {
        throw new Error(`Invalid XML: ${broken.textContent}`);
      }
      const all = (parent: Element | Document, name: string) => [
        ...parent.getElementsByTagNameNS("*", name),
      ];
      const typed = (parent: Element, name: string, type: string) =>
        all(parent, name).find((element) => element.getAttribute("type") === type)?.textContent ??
        "";
      // An inline code is an element: its text in TMX, its `equiv` in XLIFF.
      const segment = (element: Element | undefined) =>
        [...(element?.childNodes ?? [])]
          .map((node) =>
            node instanceof Element
              ? node.textContent || (node.getAttribute("equiv") ?? "")
              : (node.textContent ?? ""),
          )
          .join("");

      if (format === "tmx") {
        return all(document, "tu").map((unit) => {
          const [source, target] = all(unit, "tuv");
          return {
            sourceLocale: source?.getAttribute("xml:lang") ?? "",
            targetLocale: target?.getAttribute("xml:lang") ?? "",
            sourceText: segment(source && all(source, "seg")[0]),
            targetText: segment(target && all(target, "seg")[0]),
            // TMX names only the statuses that are not approved.
            reviewStatus: typed(unit, "prop", "x-review-status") || "approved",
            externalKey: unit.getAttribute("tuid") ?? "",
            stringKey: typed(unit, "prop", "x-string-key"),
            context: typed(unit, "prop", "x-context"),
            project: typed(unit, "prop", "x-project"),
          };
        });
      }
      const root = document.documentElement;
      return all(document, "unit").map((unit) => ({
        sourceLocale: root.getAttribute("srcLang") ?? "",
        targetLocale: root.getAttribute("trgLang") ?? "",
        sourceText: segment(all(unit, "source")[0]),
        targetText: segment(all(unit, "target")[0]),
        reviewStatus: typed(unit, "meta", "review-status"),
        externalKey: unit.getAttribute("name") ?? "",
        stringKey: typed(unit, "meta", "string-key"),
        context:
          all(unit, "note").find((note) => note.getAttribute("category") === "context")
            ?.textContent ?? "",
        project: typed(unit, "meta", "project"),
      }));
    },
    { xml, format },
  );
}

/** The entries an exported file holds, sorted, read without the app's own parsers. */
export async function readExportedFile(page: Page, format: MemoryFormat, body: Buffer) {
  if (format === "csv") {
    // Every line break in the CSV is CRLF, also inside a cell. The import reads it back as LF.
    return sortUnits(tableUnits(parseCsv(body.toString("utf8").replaceAll("\r\n", "\n"))));
  }
  if (format === "xlsx") {
    const workbook = XLSX.read(body, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    return sortUnits(
      tableUnits(XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: "" })),
    );
  }
  return sortUnits(await xmlUnits(page, format, body.toString("utf8")));
}

// ---------------------------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------------------------

/** A file for the import dialog. */
export function memoryFile(name: string, body: Buffer | string): UploadFile {
  return { name, mimeType: "application/octet-stream", buffer: Buffer.from(body) };
}

/**
 * Chooses a file in the import dialog, which uploads it and reads its languages, and returns the
 * import's id once its report page is open.
 */
export async function startMemoryImport(
  page: Page,
  organizationSlug: string,
  memoryId: string,
  file: UploadFile,
) {
  await openMemoryPage(page, organizationSlug, memoryId);
  await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.importAction));
  const dialog = page.getByRole("dialog", {
    name: uiText(importMemoryDialogMessages.importDialogTitle),
  });
  await dialog.waitFor({ state: "visible" });
  await dialog.locator('input[type="file"]').setInputFiles(file);
  return waitForReport(page);
}

/** What a person can choose on the languages step. It starts on Need review and Keep existing. */
export type ImportChoices = { approved?: boolean; overwrite?: boolean };

/** Presses the button of the languages step that previews the import. */
export function previewImportButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(memoryImportReviewMessages.preview),
    exact: true,
  });
}

/** Chooses the options of the languages step, previews, and waits for the review of that preview. */
export async function previewMemoryImport(
  page: Page,
  attemptId: string,
  choices: ImportChoices = {},
) {
  expect(await waitForMemoryImport(attemptId, ["preview_completed", "failed"])).toEqual({
    status: "preview_completed",
    failureCode: null,
  });
  const preview = previewImportButton(page);
  await preview.waitFor({ state: "visible", timeout: 60_000 });
  const report = page.getByTestId("page-translation-memory-import");
  if (choices.approved) {
    await pressOption(
      report,
      uiText(memoryImportOptionsFieldsMessages.importReviewStatusLabel),
      uiText(memoryImportOptionsFieldsMessages.importReviewStatusApproved),
    );
  }
  if (choices.overwrite) {
    await pressOption(
      report,
      uiText(memoryImportOptionsFieldsMessages.importConflictModeLabel),
      uiText(memoryImportOptionsFieldsMessages.importConflictModeOverwrite),
    );
  }
  const earlier = (await readAttempt(attemptId)).completedAt;
  await preview.click();
  await vi.waitFor(async () => {
    const attempt = await readAttempt(attemptId);
    expect(attempt.status).toBe("preview_completed");
    expect(attempt.completedAt).not.toEqual(earlier);
  }, IMPORT_WORK);
  await importEntriesButton(page).waitFor({ state: "visible", timeout: 60_000 });
  return readAttempt(attemptId);
}

/** The button that writes a previewed file to the memory. */
export function importEntriesButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(memoryImportReportMessages.importEntries),
    exact: true,
  });
}

/**
 * Aligns two files on the memory's page, changes the pairs with `review`, imports the ones left
 * selected, and returns the finished import.
 */
export async function alignMemoryFiles(
  page: Page,
  organizationSlug: string,
  memoryId: string,
  input: {
    source: UploadFile;
    target: UploadFile;
    sourceLocale: string;
    targetLocale: string;
    review: () => Promise<void>;
    /** How many pairs are selected after `review`. */
    selected: number;
  },
) {
  const before = await snapshotEntries(memoryId);
  await openMemoryPage(page, organizationSlug, memoryId);
  await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.alignAction));
  await page.getByTestId("page-translation-memory-align").waitFor({ timeout: 60_000 });
  // A chosen file replaces its input, so the first input left is always the next file's.
  for (const file of [input.source, input.target]) {
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await page.getByText(file.name, { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
  }
  await chooseLocale(page, uiText(alignFilesPageMessages.sourceLocale), input.sourceLocale);
  await chooseLocale(page, uiText(alignFilesPageMessages.targetLocale), input.targetLocale);
  await page
    .getByRole("button", { name: uiText(alignFilesPageMessages.align), exact: true })
    .click();
  await page.getByRole("table").waitFor({ timeout: 60_000 });
  await input.review();
  await page
    .getByRole("button", {
      name: uiText(alignFilesPageMessages.import, { count: input.selected }),
      exact: true,
    })
    .click();
  return confirmMemoryImport(page, memoryId, await waitForReport(page), before);
}

/**
 * Imports a file from the memory's page, with the languages the app suggests. It checks that the
 * preview wrote nothing, presses **Import entries**, and returns the finished import.
 */
export async function importMemoryFile(
  page: Page,
  organizationSlug: string,
  memoryId: string,
  file: UploadFile,
  choices: ImportChoices = {},
) {
  const before = await snapshotEntries(memoryId);
  const attemptId = await startMemoryImport(page, organizationSlug, memoryId, file);
  await previewMemoryImport(page, attemptId, choices);
  return confirmMemoryImport(page, memoryId, attemptId, before);
}

/** Presses **Import entries** once the preview is done. `before` is the memory before it began. */
export async function confirmMemoryImport(
  page: Page,
  memoryId: string,
  attemptId: string,
  before: Awaited<ReturnType<typeof snapshotEntries>>,
) {
  expect(await waitForMemoryImport(attemptId, ["preview_completed", "failed"])).toEqual({
    status: "preview_completed",
    failureCode: null,
  });
  const confirm = importEntriesButton(page);
  await confirm.waitFor({ state: "visible", timeout: 60_000 });
  expect(await snapshotEntries(memoryId), "a preview writes nothing").toEqual(before);

  await confirm.click();
  await waitForMemoryImport(attemptId, ["completed", "partially_successful", "failed"]);
  return readAttempt(attemptId);
}
