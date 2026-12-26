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

import { glossaryConceptListMessages } from "@/packages/glossaries/browsing-concepts/glossary-concept-list.messages";
import { exportGlossaryDialogMessages } from "@/packages/glossaries/exchanging-terms/export-glossary-dialog.messages";
import { glossaryHeaderMessages } from "@/packages/glossaries/editing-glossaries/glossary-header.messages";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Locator, Page, Request, Route } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { glossaryImportMessages } from "@/packages/glossaries/exchanging-terms/glossary-import.messages";
import { glossaryRunMessages } from "@/packages/glossaries/exchanging-terms/glossary-runs.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { dismissUpdateAnnouncer, openPage } from "../fixtures/browser";
import { readPlaywrightDownload } from "./project-files";
import { IMPORT_WORK, chooseMenuItem, csvFile, waitForPathId } from "./library-fixture";
import { uiText } from "./ui-text";

const detailMessages = glossaryDetailPageContentMessages;
const historyMessages = glossaryRunMessages;
const importMessages = glossaryImportMessages;

/** Time for the app to show something it already has, such as a polled status. */
export const UI_WAIT = { timeout: 30_000 };

export type GlossaryFormat = "csv" | "xlsx" | "tbx";
export const GLOSSARY_FORMATS: readonly GlossaryFormat[] = ["csv", "xlsx", "tbx"];

/** A file for a file input. */
export type UploadFile = { name: string; mimeType: string; buffer: Buffer };

/** One concept as a file or the database holds it: its id and its terms as `locale: term`. */
export type InterchangeConcept = {
  conceptId: string;
  /** Not every format carries it: TBX has no primary term. */
  primaryTerm?: string;
  terms: { locale: string; term: string }[];
};

export function glossaryPath(organizationSlug: string, glossaryId: string, suffix = "") {
  return organizationPath(organizationSlug, `/glossaries/${glossaryId}${suffix}`);
}

export function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ---------------------------------------------------------------------------------------------- */
/* Database                                                                                        */
/* ---------------------------------------------------------------------------------------------- */

/** Every live term of a glossary with its concept, as the interchange worker exports them. */
export async function readGlossaryConcepts(glossaryId: string): Promise<InterchangeConcept[]> {
  const rows = await db
    .select({
      conceptId: schema.glossaryConcepts.id,
      primaryTerm: schema.glossaryConcepts.primaryTerm,
      termId: schema.glossaryTerms.id,
      locale: schema.glossaryTerms.locale,
      term: schema.glossaryTerms.term,
    })
    .from(schema.glossaryConcepts)
    .innerJoin(
      schema.glossaryTerms,
      and(
        eq(schema.glossaryTerms.conceptId, schema.glossaryConcepts.id),
        isNull(schema.glossaryTerms.archivedAt),
      ),
    )
    .where(
      and(
        eq(schema.glossaryConcepts.glossaryId, glossaryId),
        isNull(schema.glossaryConcepts.archivedAt),
      ),
    );
  const byId = new Map<string, InterchangeConcept>();
  for (const row of rows) {
    const concept = byId.get(row.conceptId) ?? {
      conceptId: row.conceptId,
      primaryTerm: row.primaryTerm,
      terms: [],
    };
    concept.terms.push({ locale: row.locale ?? "", term: row.term ?? "" });
    byId.set(row.conceptId, concept);
  }
  return [...byId.values()];
}

/**
 * Each live concept's live terms as `locale: term | status | review status`, with `, forbidden`
 * after the status of a forbidden term. Terms and concepts are sorted, so two glossaries with the
 * same content read the same, whatever their ids.
 */
export async function readTermStates(glossaryId: string): Promise<string[][]> {
  const rows = await db
    .select({
      conceptId: schema.glossaryTerms.conceptId,
      locale: schema.glossaryTerms.locale,
      term: schema.glossaryTerms.term,
      status: schema.glossaryTerms.status,
      forbidden: schema.glossaryTerms.forbidden,
      reviewStatus: schema.glossaryTerms.reviewStatus,
    })
    .from(schema.glossaryTerms)
    .innerJoin(
      schema.glossaryConcepts,
      eq(schema.glossaryConcepts.id, schema.glossaryTerms.conceptId),
    )
    .where(
      and(
        eq(schema.glossaryTerms.glossaryId, glossaryId),
        isNull(schema.glossaryTerms.archivedAt),
        isNull(schema.glossaryConcepts.archivedAt),
      ),
    );
  const byConcept = new Map<string, string[]>();
  for (const { conceptId, locale, term, status, forbidden, reviewStatus } of rows) {
    const terms = byConcept.get(conceptId!) ?? [];
    terms.push(`${locale}: ${term} | ${status}${forbidden ? ", forbidden" : ""} | ${reviewStatus}`);
    byConcept.set(conceptId!, terms);
  }
  return [...byConcept.values()]
    .map((terms) => terms.sort())
    .sort((left, right) => (left.join() < right.join() ? -1 : 1));
}

/** The ids of a concept and its terms, by the concept's primary term and the term's locale. */
export async function readTermIds(glossaryId: string) {
  const rows = await db
    .select({
      conceptId: schema.glossaryConcepts.id,
      primaryTerm: schema.glossaryConcepts.primaryTerm,
      termId: schema.glossaryTerms.id,
      locale: schema.glossaryTerms.locale,
    })
    .from(schema.glossaryConcepts)
    .innerJoin(schema.glossaryTerms, eq(schema.glossaryTerms.conceptId, schema.glossaryConcepts.id))
    .where(eq(schema.glossaryConcepts.glossaryId, glossaryId));
  const ids: Record<string, { conceptId: string; terms: Record<string, string> }> = {};
  for (const row of rows) {
    const concept = (ids[row.primaryTerm] ??= { conceptId: row.conceptId, terms: {} });
    concept.terms[row.locale ?? ""] = row.termId;
  }
  return ids;
}

/**
 * Every column of every concept and term of a glossary, archived ones too, ordered by id. Two equal
 * snapshots mean nothing was written, not even a timestamp.
 */
export async function snapshotGlossary(glossaryId: string) {
  const concepts = await db
    .select()
    .from(schema.glossaryConcepts)
    .where(eq(schema.glossaryConcepts.glossaryId, glossaryId))
    .orderBy(asc(schema.glossaryConcepts.id));
  const terms = await db
    .select()
    .from(schema.glossaryTerms)
    .where(eq(schema.glossaryTerms.glossaryId, glossaryId))
    .orderBy(asc(schema.glossaryTerms.id));
  return { concepts, terms };
}

const runColumns = {
  id: schema.glossaryImportRuns.id,
  glossaryId: schema.glossaryImportRuns.glossaryId,
  operation: schema.glossaryImportRuns.operation,
  format: schema.glossaryImportRuns.format,
  mode: schema.glossaryImportRuns.mode,
  status: schema.glossaryImportRuns.status,
  sourceFilename: schema.glossaryImportRuns.sourceFilename,
  resultFilename: schema.glossaryImportRuns.resultFilename,
  counts: schema.glossaryImportRuns.counts,
  errorCode: schema.glossaryImportRuns.errorCode,
  errorMessage: schema.glossaryImportRuns.errorMessage,
  backupObjectKey: schema.glossaryImportRuns.backupObjectKey,
  createdAt: schema.glossaryImportRuns.createdAt,
};

/** Every import and export run of a glossary, oldest first. */
export async function readInterchangeRuns(glossaryId: string) {
  return db
    .select(runColumns)
    .from(schema.glossaryImportRuns)
    .where(eq(schema.glossaryImportRuns.glossaryId, glossaryId))
    .orderBy(asc(schema.glossaryImportRuns.createdAt));
}

export type InterchangeRun = Awaited<ReturnType<typeof readInterchangeRuns>>[number];

/** Waits for an import or export run to end, completed or failed, and returns it. */
export async function waitForInterchangeRun(runId: string) {
  return vi.waitFor(async () => {
    const [run] = await db
      .select(runColumns)
      .from(schema.glossaryImportRuns)
      .where(eq(schema.glossaryImportRuns.id, runId));
    expect(run?.status).toMatch(/^(completed|failed)$/);
    return run!;
  }, IMPORT_WORK);
}

/** Adds a finished run to a glossary directly, for a history the test does not create in the app. */
export async function seedInterchangeRun(
  glossary: { organizationId: string; glossaryId: string },
  input: {
    operation: "import" | "export";
    format: GlossaryFormat;
    mode: string;
    status: "completed" | "failed";
    sourceFilename?: string;
    resultFilename?: string;
  },
) {
  const [run] = await db
    .insert(schema.glossaryImportRuns)
    .values({
      organizationId: glossary.organizationId,
      glossaryId: glossary.glossaryId,
      operation: input.operation,
      format: input.format,
      mode: input.mode,
      status: input.status,
      sourceFilename: input.sourceFilename ?? null,
      resultFilename: input.resultFilename ?? null,
      completedAt: new Date(),
    })
    .returning({ id: schema.glossaryImportRuns.id });
  return run!.id;
}

/* ---------------------------------------------------------------------------------------------- */
/* Comparing content                                                                               */
/* ---------------------------------------------------------------------------------------------- */

/** Concepts by id, each with its terms as sorted `locale=term` strings: order does not matter. */
export function termsById(concepts: readonly InterchangeConcept[]) {
  const byId: Record<string, string[]> = {};
  for (const concept of concepts) {
    const terms = (byId[concept.conceptId] ??= []);
    terms.push(...concept.terms.map(({ locale, term }) => `${locale}=${term}`));
    terms.sort();
  }
  return byId;
}

/** Each concept's terms as one sorted list, sorted: compares content whose concept ids differ. */
export function termSets(concepts: readonly InterchangeConcept[]) {
  return Object.values(termsById(concepts))
    .map((terms) => terms.join(" | "))
    .sort();
}

/** `termSets` for a `GlossaryContent` fixture, such as what `seedGlossary` takes. */
export function fixtureTermSets(content: Record<string, Record<string, string>>) {
  return Object.values(content)
    .map((terms) =>
      Object.entries(terms)
        .map(([locale, term]) => `${locale.replace(/#\d+$/, "")}=${term}`)
        .sort()
        .join(" | "),
    )
    .sort();
}

/* ---------------------------------------------------------------------------------------------- */
/* Parsing downloaded files                                                                        */
/* ---------------------------------------------------------------------------------------------- */

/** Parses RFC 4180 CSV: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

/** Turns header-and-rows tables into objects keyed by header. */
function tableRecords(rows: string[][]) {
  const [header = [], ...body] = rows;
  return body.map((cells) =>
    Object.fromEntries(header.map((name, index) => [name, String(cells[index] ?? "")])),
  );
}

function groupTermRows(
  rows: Record<string, string>[],
  primaryTerms: Record<string, string> = {},
): InterchangeConcept[] {
  const byId = new Map<string, InterchangeConcept>();
  for (const row of rows) {
    const conceptId = String(row.conceptId ?? "");
    const concept = byId.get(conceptId) ?? {
      conceptId,
      primaryTerm: row.primaryTerm ?? primaryTerms[conceptId],
      terms: [],
    };
    concept.terms.push({ locale: String(row.locale ?? ""), term: String(row.term ?? "") });
    byId.set(conceptId, concept);
  }
  return [...byId.values()];
}

/** Reads the CSV the interchange worker writes: one row per term, with its concept's fields. */
export function parseGlossaryCsv(body: Buffer) {
  return groupTermRows(tableRecords(parseCsv(body.toString("utf8"))));
}

/** Reads the XLSX the interchange worker writes: a Concepts sheet and a Terms sheet. */
export function parseGlossaryXlsx(body: Buffer) {
  const workbook = XLSX.read(body, { type: "buffer" });
  const sheet = (name: string) => {
    const found = workbook.Sheets[name];
    if (!found) throw new Error(`The workbook has no ${name} sheet: ${workbook.SheetNames}`);
    return tableRecords(
      XLSX.utils.sheet_to_json<string[]>(found, { header: 1, raw: false, defval: "" }),
    );
  };
  const primaryTerms = Object.fromEntries(
    sheet("Concepts").map((row) => [row.conceptId ?? "", row.primaryTerm ?? ""]),
  );
  return groupTermRows(sheet("Terms"), primaryTerms);
}

/**
 * Reads a TBX file, an export (TBX-Basic) or a replace backup, with the browser's XML parser.
 * Concept ids lose the `c-` prefix TBX gives them. Fails when the file is not well-formed XML.
 */
export async function parseGlossaryTbx(page: Page, body: Buffer): Promise<InterchangeConcept[]> {
  const parsed = await page.evaluate((xml) => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) {
      return { error: doc.getElementsByTagName("parsererror")[0]!.textContent ?? "parse error" };
    }
    const concepts = [...doc.getElementsByTagName("conceptEntry")].map((entry) => ({
      conceptId: entry.getAttribute("id") ?? "",
      terms: [...entry.getElementsByTagName("langSec")].flatMap((langSec) => {
        const locale = langSec.getAttribute("xml:lang") || langSec.getAttribute("lang") || "";
        return [...langSec.getElementsByTagName("termSec")].map((termSec) => ({
          locale,
          term: termSec.getElementsByTagName("term")[0]?.textContent ?? "",
        }));
      }),
    }));
    return { concepts };
  }, body.toString("utf8"));
  if ("error" in parsed) {
    throw new Error(`TBX is not well-formed: ${parsed.error}`);
  }
  return parsed.concepts!.map((concept) => ({
    ...concept,
    conceptId: concept.conceptId.replace(/^c-/, ""),
  }));
}

/** Parses a downloaded glossary file in its own format. */
export async function parseGlossaryFile(page: Page, format: GlossaryFormat, body: Buffer) {
  if (format === "csv") return parseGlossaryCsv(body);
  if (format === "xlsx") return parseGlossaryXlsx(body);
  return parseGlossaryTbx(page, body);
}

/** The MIME type the import picker sends for a file in this format. */
export function glossaryMimeType(format: GlossaryFormat) {
  if (format === "csv") return "text/csv";
  if (format === "xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return "application/xml";
}

/* ---------------------------------------------------------------------------------------------- */
/* The app                                                                                         */
/* ---------------------------------------------------------------------------------------------- */

/**
 * Previews a file with this mode from the glossary page, which must be open, and waits for the
 * preview to end. Returns its id and the run. Nothing is imported yet.
 */
export async function previewFileInApp(page: Page, mode: MessageDescriptor, file: UploadFile) {
  const importPage = await openImportPage(page);
  // Each choice's name also holds its description, so match the start of it.
  await importPage
    .getByRole("radio", { name: new RegExp(`^${escapeRegExp(uiText(mode))}`) })
    .check();
  await importFileInput(importPage).setInputFiles(file);
  // The button waits for the file to be uploaded and read.
  await previewImportButton(importPage).click(UI_WAIT);
  const previewId = await waitForPathId(page, /\/glossaries\/[^/]+\/imports\/(?!new$)[^/]+$/);
  await page.getByTestId("page-glossary-import").waitFor({ state: "visible", ...UI_WAIT });
  return { previewId, preview: await waitForInterchangeRun(previewId) };
}

/**
 * Previews a file with this mode from the glossary page, which must be open, imports it from the
 * review, and waits for the import to end. Returns the import's id and run.
 */
export async function importFileInApp(page: Page, mode: MessageDescriptor, file: UploadFile) {
  const { previewId } = await previewFileInApp(page, mode, file);
  await importConceptsButton(page).click(UI_WAIT);
  const runId = await waitForPathId(
    page,
    new RegExp(`/glossaries/[^/]+/imports/(?!${escapeRegExp(previewId)}$)[^/]+$`),
  );
  await page.getByTestId("page-glossary-import").waitFor({ state: "visible", ...UI_WAIT });
  return { runId, run: await waitForInterchangeRun(runId) };
}

/** `importFileInApp` with a CSV of these rows. */
export async function importCsvInApp(
  page: Page,
  mode: MessageDescriptor,
  rows: readonly string[],
  name = "terms.csv",
) {
  return importFileInApp(page, mode, csvFile(name, rows));
}

/** Opens the import page from the glossary page's menu. */
export async function openImportPage(page: Page) {
  await dismissUpdateAnnouncer(page, 1_000);
  await chooseMenuItem(
    page,
    page.getByRole("button", { name: uiText(glossaryHeaderMessages.moreActions) }),
    uiText(glossaryHeaderMessages.importGlossary),
  );
  const importPage = page.getByTestId("page-glossary-import-new");
  await importPage.waitFor({ state: "visible", ...UI_WAIT });
  return importPage;
}

export function importFileInput(importPage: Locator) {
  return importPage.locator('input[type="file"]');
}

export function previewImportButton(importPage: Locator) {
  return importPage.getByRole("button", {
    name: uiText(importMessages.previewImport),
    exact: true,
  });
}

/** The review's "Import N concepts" button, whatever the number. */
export function importConceptsButton(page: Page) {
  const names = [1, 2].map((count) =>
    escapeRegExp(uiText(importMessages.importConcepts, { count })).replace(/[12]/, "\\d+"),
  );
  return page
    .getByTestId("page-glossary-import")
    .getByRole("button", { name: new RegExp(`^(${names.join("|")})$`) });
}

/** Opens the export dialog from the glossary page's menu. */
export async function openExportDialog(page: Page) {
  await dismissUpdateAnnouncer(page, 1_000);
  await chooseMenuItem(
    page,
    page.getByRole("button", { name: uiText(glossaryHeaderMessages.moreActions) }),
    uiText(glossaryHeaderMessages.exportGlossary),
  );
  const dialog = page.getByRole("dialog", {
    name: uiText(exportGlossaryDialogMessages.exportGlossaryTitle),
  });
  await dialog.waitFor({ state: "visible" });
  return dialog;
}

/** The field that says what goes in the file. It can only change while the list has a filter on. */
export function exportScopeField(dialog: Locator) {
  return dialog.getByRole("combobox", {
    name: uiText(exportGlossaryDialogMessages.exportScopeLabel),
  });
}

/** Picks the row that starts with this text. A note or the number of filters comes after it. */
async function pickExportOption(field: Locator, text: string) {
  await field.click();
  const option = field.page().getByRole("option", { name: new RegExp(`^${escapeRegExp(text)}`) });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** Chooses the file format in the open export dialog. */
export async function chooseExportFormat(dialog: Locator, format: GlossaryFormat) {
  await pickExportOption(
    dialog.getByRole("combobox", { name: uiText(exportGlossaryDialogMessages.exportFormatLabel) }),
    format.toUpperCase(),
  );
}

/** Chooses a format and scope in the open export dialog, ready to start. */
export async function chooseExport(
  dialog: Locator,
  format: GlossaryFormat,
  scope: "complete" | "filtered",
) {
  await chooseExportFormat(dialog, format);
  const scopeField = exportScopeField(dialog);
  // Without a filter there is only the complete glossary.
  if (scope === "complete" && (await scopeField.isDisabled())) return;
  await pickExportOption(
    scopeField,
    uiText(
      scope === "complete"
        ? exportGlossaryDialogMessages.exportScopeComplete
        : exportGlossaryDialogMessages.exportScopeFiltered,
    ),
  );
}

export function exportStartButton(dialog: Locator) {
  return dialog.getByRole("button", {
    name: uiText(exportGlossaryDialogMessages.exportStart),
    exact: true,
  });
}

/**
 * Exports the open glossary in this format and scope, waits for the run to end on the worker, and
 * downloads the file from its report. Returns the run and the file.
 */
export async function exportInApp(
  page: Page,
  format: GlossaryFormat,
  scope: "complete" | "filtered",
) {
  const dialog = await openExportDialog(page);
  await chooseExport(dialog, format, scope);
  await exportStartButton(dialog).click();
  const runId = await waitForPathId(page, /\/glossaries\/[^/]+\/imports\/[^/]+$/);
  await page.getByTestId("page-glossary-import").waitFor({ state: "visible", ...UI_WAIT });
  const run = await waitForInterchangeRun(runId);
  expect(run).toMatchObject({ operation: "export", status: "completed", format });
  const file = await downloadExport(page);
  return { runId, run, file };
}

/** The report page's "Download export" button. */
export function downloadExportButton(page: Page) {
  return page
    .getByTestId("page-glossary-import")
    .getByRole("button", { name: uiText(historyMessages.download), exact: true });
}

/** The report page's "Download backup" button. */
export function downloadBackupButton(page: Page) {
  return page
    .getByTestId("page-glossary-import")
    .getByRole("button", { name: uiText(historyMessages.backup), exact: true });
}

/** Downloads the export from the open report, once the report shows it is ready. */
export async function downloadExport(page: Page) {
  return downloadWith(page, downloadExportButton(page));
}

/** Clicks a download button and returns the file the browser saved. */
export async function downloadWith(page: Page, button: Locator) {
  await button.waitFor({ state: "visible", ...UI_WAIT });
  const [download] = await Promise.all([page.waitForEvent("download", UI_WAIT), button.click()]);
  expect(await download.failure()).toBeNull();
  return {
    filename: download.suggestedFilename(),
    body: await readPlaywrightDownload(download),
  };
}

/** Counts the downloads the page starts until `stop` is called. */
export function countDownloads(page: Page) {
  let count = 0;
  const onDownload = () => {
    count += 1;
  };
  page.on("download", onDownload);
  return {
    count: () => count,
    stop: () => page.off("download", onDownload),
  };
}

/**
 * Searches the glossary's concepts. The search button renders before the page hydrates, and a
 * click that lands before then does nothing, so it clicks until the search box opens.
 */
export async function searchConcepts(page: Page, text: string) {
  const label = uiText(glossaryConceptListMessages.searchConceptsLabel);
  const box = page.getByRole("searchbox", { name: label });
  for (let attempt = 0; attempt < 3 && !(await box.isVisible()); attempt += 1) {
    await page.getByRole("button", { name: label, exact: true }).click();
    try {
      await box.waitFor({ state: "visible", timeout: 5_000 });
    } catch {
      // Retry below.
    }
  }
  await box.fill(text);
}

/** Opens a glossary's import/export history. Its runs load after the page shows. */
export async function openInterchangeHistory(
  page: Page,
  organizationSlug: string,
  glossaryId: string,
) {
  await openPage(
    page,
    glossaryPath(organizationSlug, glossaryId, "/imports"),
    "page-glossary-imports",
  );
}

/** A run's card in the open history, found by the name the history gives it. */
export function historyRunCard(page: Page, runName: string) {
  return (
    page
      .locator("div")
      .filter({ has: page.getByText(runName, { exact: true }) })
      .filter({ hasText: uiText(historyMessages.viewReport) })
      // The preview of an import carries the same file name.
      .filter({ hasNot: page.getByText(uiText(historyMessages.preview), { exact: true }) })
      .last()
  );
}

/** Opens a run's report from its card in the open history. Returns the report's run id. */
export async function openReportFromHistory(page: Page, runName: string) {
  const card = historyRunCard(page, runName);
  await card.waitFor({ state: "visible", ...UI_WAIT });
  await card.getByText(uiText(historyMessages.viewReport), { exact: true }).click();
  const runId = await waitForPathId(page, /\/glossaries\/[^/]+\/imports\/[^/]+$/);
  await page.getByTestId("page-glossary-import").waitFor({ state: "visible", ...UI_WAIT });
  return runId;
}

/** The report's summary line: operation, format and status, such as `import · CSV · completed`. */
export function reportSummary(
  page: Page,
  run: { operation: string; format: string; status: string },
) {
  return page
    .getByTestId("page-glossary-import")
    .getByText(
      new RegExp(
        `${escapeRegExp(`${run.operation} · ${run.format.toUpperCase()} · ${run.status}`)}$`,
      ),
    );
}

/** Reloads the open report and returns the report go-svc sent it, with mode, counts and entries. */
export async function reloadReport(page: Page, runId: string) {
  const response = page.waitForResponse(
    (candidate) =>
      candidate.request().method() === "GET" &&
      new URL(candidate.url()).pathname.endsWith(`/import-reports/${runId}`) &&
      candidate.ok(),
    { timeout: 60_000 },
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByTestId("page-glossary-import").waitFor({ state: "visible", ...UI_WAIT });
  return (await (await response).json()) as {
    report: {
      id: string;
      glossaryId: string;
      operation: string;
      mode: string;
      status: string;
      format: string;
      counts: Record<string, number>;
      sourceFilename: string | null;
      resultFilename: string | null;
      errorCode: string | null;
      errorMessage: string | null;
    };
    entries: {
      severity: string;
      code: string;
      message: string;
      sourceRow: number | null;
      conceptId: string | null;
      termId: string | null;
      field: string | null;
    }[];
  };
}

/**
 * Makes go-svc requests that match fail with a server error while `failing` is on. go-svc is on
 * another origin, so the response allows it; the browser's CORS preflight goes through.
 */
export async function failGoSvcRequests(
  page: Page,
  matches: (url: URL, request: Request) => boolean,
  { times = Number.POSITIVE_INFINITY, message = "E2E injected failure" } = {},
) {
  let failed = 0;
  let failing = true;
  const urlMatches = (url: URL) => url.pathname.startsWith("/v1/");
  const handler = async (route: Route) => {
    const request = route.request();
    if (
      !failing ||
      failed >= times ||
      request.method() === "OPTIONS" ||
      !matches(new URL(request.url()), request)
    ) {
      return route.fallback();
    }
    failed += 1;
    await route.fulfill({
      status: 500,
      headers: { "access-control-allow-origin": "*" },
      json: { error: "internal_error", message },
    });
  };
  await page.route(urlMatches, handler);
  return {
    failed: () => failed,
    stopFailing: () => {
      failing = false;
    },
    dispose: () => page.unroute(urlMatches, handler),
  };
}
