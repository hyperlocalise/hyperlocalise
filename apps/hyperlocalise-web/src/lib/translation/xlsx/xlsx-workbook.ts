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
import JSZip from "jszip";
import * as XLSX from "xlsx";

import {
  err,
  fromThrowable,
  fromThrowableAsync,
  isErr,
  ok,
  type Result,
} from "@/lib/primitives/result/results";

import { readXlsxHeadersFooters, type XlsxHeaderFooterEntry } from "./xlsx-headers-footers";
import { worksheetPartsByName } from "./xlsx-parts";
import {
  resolveXlsxHeaderColumns,
  sameXlsxLocale,
  xlsxLocaleColumn,
  type XlsxHeaderColumns,
} from "./xlsx-columns";

// Mirrors internal/i18n/translationfileparser/xlsx_parser.go. Each visible sheet is read in
// one of two layouts chosen from its first row and the source locale:
//   - multilingual: row 1 has a source-locale column; each later row is one entry keyed by
//     its key column, or `Sheet!N:N` when the key is empty or repeats an earlier key.
//   - cell: no source-locale column; every text cell is one entry keyed `Sheet!B3`.
// Formulas, numbers, dates, booleans, and text without letters are never entries.

export const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const XLSX_SHEET_SEPARATOR = "!";

/** Bounds the decompressed workbook; SheetJS has no limit of its own. */
const XLSX_MAX_UNZIPPED_BYTES = 256 * 1024 * 1024;
const LETTER_PATTERN = /\p{L}/u;
const HIDDEN_SHEET_STATE_NONE = 0;
/** Zero-based index of XFD, the last column Excel has. */
export const MAX_COLUMN_INDEX = 16_383;

export type XlsxWorkbookError = { code: "invalid_xlsx" } | { code: "xlsx_too_large" };

export type XlsxEntry = {
  key: string;
  text: string;
  sheet: string;
  cell: string;
  comment: string;
  maxLength: number;
  /** What each placeholder in `text` stands for, in a page header or footer. */
  inlineTags?: Record<string, string>;
};

export type XlsxCell = {
  /** Raw value as text: shared or inline strings as written, numbers in JS notation. */
  value: string;
  isText: boolean;
  hasFormula: boolean;
};

export type XlsxCellCoord = {
  row: number;
  col: number;
};

export type XlsxMergeRange = {
  start: XlsxCellCoord;
  end: XlsxCellCoord;
};

/**
 * Finds the top-left anchor of the merge range covering a cell. Ranges are kept as they are
 * declared and indexed per column on first lookup, so a merge spanning a whole sheet costs
 * the same as a small one.
 */
export class XlsxMergedCells {
  private readonly ranges: readonly XlsxMergeRange[];
  private readonly byColumn = new Map<number, XlsxMergeRange[]>();

  constructor(ranges: readonly XlsxMergeRange[]) {
    this.ranges = ranges;
  }

  anchorOf(row: number, column: number): XlsxCellCoord | undefined {
    if (this.ranges.length === 0) {
      return undefined;
    }
    const ranges = this.columnRanges(column);
    // Merges in one sheet never overlap, so the ranges covering a column are disjoint in
    // rows: the candidate is the last range starting at or above `row`.
    let low = 0;
    let high = ranges.length - 1;
    let found: XlsxMergeRange | undefined;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const range = ranges[middle];
      if (range.start.row <= row) {
        found = range;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    return found && row <= found.end.row ? found.start : undefined;
  }

  /**
   * The first column from `column` on that no range covers in the rows `isWritten` accepts.
   * A range is passed only when the column after it `fits`, so one that spans the whole sheet
   * does not move the column.
   */
  freeColumn(
    column: number,
    rowCount: number,
    isWritten: (row: number) => boolean,
    fits: (column: number) => boolean,
  ): number {
    let free = column;
    const ranges = this.ranges.toSorted((left, right) => left.start.col - right.start.col);
    for (const { start, end } of ranges) {
      if (start.col > free || free > end.col || !fits(end.col + 1)) {
        continue;
      }
      for (let row = start.row; row <= Math.min(end.row, rowCount - 1); row += 1) {
        if (isWritten(row)) {
          free = end.col + 1;
          break;
        }
      }
    }
    return free;
  }

  private columnRanges(column: number): XlsxMergeRange[] {
    let ranges = this.byColumn.get(column);
    if (!ranges) {
      ranges = this.ranges
        .filter((range) => range.start.col <= column && column <= range.end.col)
        .toSorted((left, right) => left.start.row - right.start.row);
      this.byColumn.set(column, ranges);
    }
    return ranges;
  }
}

export type XlsxSheet = {
  name: string;
  /** Cells by zero-based row, then zero-based column. */
  rows: ReadonlyMap<number, ReadonlyMap<number, XlsxCell>>;
  /** Merge ranges, resolved to their top-left anchor on lookup. */
  mergedCells: XlsxMergedCells;
  /** One past the last row with a value. */
  rowCount: number;
  /** One past the last column with a value, across all rows. */
  columnCount: number;
  columns: XlsxHeaderColumns;
  /** Multilingual row keys by zero-based row, from row 2 on. */
  rowKeys: ReadonlyMap<number, string>;
  /** The text of the page headers and footers, when the workbook was loaded with them. */
  headersFooters: readonly XlsxHeaderFooterEntry[];
};

export type XlsxWorkbook = {
  sheets: readonly XlsxSheet[];
  /** The opened package, for writers that patch parts in place. */
  archive: JSZip;
};

/** 0-based column scheme for multilingual sheets, including headerless ones. */
export type XlsxImportOptions = {
  /** Also read the text printed at the top and bottom of each page. */
  headersFooters?: boolean;
  /** Names of the sheets to leave out. */
  skippedSheets?: readonly string[];
  firstLineContainsHeader?: boolean | null;
  columns?: {
    identifier?: number | null;
    source?: number | null;
    context?: number | null;
    maxLength?: number | null;
    /** Column each target locale's translations are written to, for example `{ fr: 10 }`. */
    targets?: Readonly<Record<string, number>>;
  };
};

function xlsxSchemeActive(options?: XlsxImportOptions): boolean {
  const columns = options?.columns;
  return (
    columns?.identifier != null ||
    columns?.source != null ||
    columns?.context != null ||
    columns?.maxLength != null
  );
}

function xlsxFirstDataRow(options?: XlsxImportOptions): number {
  if (options?.firstLineContainsHeader === false) {
    return 0;
  }
  if (options?.firstLineContainsHeader === true || xlsxSchemeActive(options)) {
    return 1;
  }
  return 1;
}

function zipEntryUncompressedSize(file: JSZip.JSZipObject): number {
  const data = (file as { _data?: { uncompressedSize?: number } })._data;
  return typeof data?.uncompressedSize === "number" && data.uncompressedSize >= 0
    ? data.uncompressedSize
    : 0;
}

/** Checks declared sizes in the zip directory before SheetJS inflates every part. */
export async function checkXlsxArchiveSize(
  content: Uint8Array,
): Promise<Result<JSZip, XlsxWorkbookError>> {
  const zip = await fromThrowableAsync(JSZip.loadAsync(content));
  if (isErr(zip)) {
    return err({ code: "invalid_xlsx" });
  }
  let total = 0;
  for (const file of Object.values(zip.value.files)) {
    total += zipEntryUncompressedSize(file);
    if (total > XLSX_MAX_UNZIPPED_BYTES) {
      return err({ code: "xlsx_too_large" });
    }
  }
  return ok(zip.value);
}

function rawCellValue(cell: XLSX.CellObject): string {
  switch (cell.t) {
    case "s":
      return typeof cell.v === "string" ? cell.v : "";
    case "n":
      return typeof cell.v === "number" ? String(cell.v) : "";
    case "b":
      return cell.v ? "1" : "0";
    case "d":
      return cell.v instanceof Date ? cell.v.toISOString() : String(cell.v ?? "");
    case "e":
      return typeof cell.w === "string" ? cell.w : "";
    default:
      return "";
  }
}

function readSheetCells(sheet: XLSX.WorkSheet) {
  const rows = new Map<number, Map<number, XlsxCell>>();
  let rowCount = 0;
  let columnCount = 0;
  for (const address of Object.keys(sheet)) {
    if (address.startsWith("!")) {
      continue;
    }
    const cell = sheet[address] as XLSX.CellObject;
    const value = rawCellValue(cell);
    const hasFormula = typeof cell.f === "string" && cell.f.length > 0;
    if (!value && !hasFormula) {
      continue;
    }
    const { r, c } = XLSX.utils.decode_cell(address);
    let row = rows.get(r);
    if (!row) {
      row = new Map();
      rows.set(r, row);
    }
    row.set(c, { value, isText: cell.t === "s", hasFormula });
    if (value) {
      rowCount = Math.max(rowCount, r + 1);
      columnCount = Math.max(columnCount, c + 1);
    }
  }
  return { rows, rowCount, columnCount };
}

function readSheetMergedCells(sheet: XLSX.WorkSheet): XlsxMergedCells {
  const merges = sheet["!merges"];
  const ranges: XlsxMergeRange[] = [];
  if (Array.isArray(merges)) {
    for (const range of merges) {
      if (!range?.s || !range?.e || range.e.r < range.s.r || range.e.c < range.s.c) {
        continue;
      }
      ranges.push({
        start: { row: range.s.r, col: range.s.c },
        end: { row: range.e.r, col: range.e.c },
      });
    }
  }
  return new XlsxMergedCells(ranges);
}

function xlsxMetaValue(
  rows: ReadonlyMap<number, ReadonlyMap<number, XlsxCell>>,
  mergedCells: XlsxMergedCells,
  row: number,
  column: number,
  firstRow: number,
): string {
  if (column < 0) {
    return "";
  }
  const direct = rows.get(row)?.get(column)?.value ?? "";
  if (direct) {
    return direct;
  }
  const anchor = mergedCells.anchorOf(row, column);
  if (!anchor || anchor.row < firstRow) {
    return "";
  }
  return rows.get(anchor.row)?.get(anchor.col)?.value ?? "";
}

function headerRow(rows: ReadonlyMap<number, ReadonlyMap<number, XlsxCell>>): string[] {
  const first = rows.get(0);
  if (!first) {
    return [];
  }
  const width = Math.max(-1, ...first.keys()) + 1;
  return Array.from({ length: width }, (_, column) => first.get(column)?.value ?? "");
}

export function xlsxCellValue(sheet: XlsxSheet, row: number, column: number): string {
  if (column < 0) {
    return "";
  }
  return sheet.rows.get(row)?.get(column)?.value ?? "";
}

export function xlsxCellAddress(row: number, column: number): string {
  return XLSX.utils.encode_cell({ r: row, c: column });
}

export function xlsxRowKey(sheetName: string, row: number): string {
  const rowNumber = String(row + 1);
  return `${sheetName}${XLSX_SHEET_SEPARATOR}${rowNumber}:${rowNumber}`;
}

/** The row-address key, suffixed with #2, #3, ... when an earlier row already uses it. */
function uniqueXlsxRowKey(seenKeys: ReadonlySet<string>, sheetName: string, row: number): string {
  const base = xlsxRowKey(sheetName, row);
  let key = base;
  for (let suffix = 2; seenKeys.has(key); suffix += 1) {
    key = `${base}#${suffix}`;
  }
  return key;
}

export function isTranslatableXlsxCell(sheet: XlsxSheet, row: number, column: number): boolean {
  const cell = sheet.rows.get(row)?.get(column);
  return Boolean(cell && cell.isText && !cell.hasFormula && LETTER_PATTERN.test(cell.value));
}

/**
 * Parses a workbook into its visible sheets. Hidden and very hidden sheets are skipped. Page
 * headers and footers are read only with `headersFooters`: SheetJS does not give them, so the
 * sheets' parts are opened a second time.
 */
export async function loadXlsxWorkbook(
  content: Uint8Array,
  options?: Pick<XlsxImportOptions, "headersFooters">,
): Promise<Result<XlsxWorkbook, XlsxWorkbookError>> {
  const archive = await checkXlsxArchiveSize(content);
  if (isErr(archive)) {
    return archive;
  }
  const parsed = fromThrowable(() =>
    XLSX.read(content, {
      type: "array",
      cellFormula: true,
      cellHTML: false,
      cellText: false,
      cellDates: false,
      cellStyles: false,
    }),
  )();
  if (isErr(parsed)) {
    return err({ code: "invalid_xlsx" });
  }
  const workbook = parsed.value;

  const seenKeys = new Set<string>();
  const sheets: XlsxSheet[] = [];
  workbook.SheetNames.forEach((name, index) => {
    const hidden = workbook.Workbook?.Sheets?.[index]?.Hidden ?? HIDDEN_SHEET_STATE_NONE;
    const worksheet = workbook.Sheets[name];
    if (hidden !== HIDDEN_SHEET_STATE_NONE || !worksheet) {
      return;
    }
    const { rows, rowCount, columnCount } = readSheetCells(worksheet);
    const mergedCells = readSheetMergedCells(worksheet);
    const columns = resolveXlsxHeaderColumns(headerRow(rows));
    const rowKeys = new Map<number, string>();
    for (let row = 1; row < rowCount; row += 1) {
      let key = xlsxMetaValue(rows, mergedCells, row, columns.key, 1).trim();
      if (!key || seenKeys.has(key)) {
        key = uniqueXlsxRowKey(seenKeys, name, row);
      }
      seenKeys.add(key);
      rowKeys.set(row, key);
    }
    sheets.push({
      name,
      rows,
      mergedCells,
      rowCount,
      columnCount,
      columns,
      rowKeys,
      headersFooters: [],
    });
  });
  if (options?.headersFooters) {
    const withHeaders = await fromThrowableAsync(loadHeadersFooters(archive.value, sheets));
    if (isErr(withHeaders)) {
      return err({ code: "invalid_xlsx" });
    }
    return ok({ sheets: withHeaders.value, archive: archive.value });
  }
  return ok({ sheets, archive: archive.value });
}

async function loadHeadersFooters(
  archive: JSZip,
  sheets: readonly XlsxSheet[],
): Promise<XlsxSheet[]> {
  const parts = await worksheetPartsByName(archive);
  const loaded: XlsxSheet[] = [];
  for (const sheet of sheets) {
    const partPath = parts.get(sheet.name);
    const xml = partPath ? await archive.file(partPath)?.async("string") : undefined;
    loaded.push(
      xml ? { ...sheet, headersFooters: readXlsxHeadersFooters(xml, sheet.name) } : sheet,
    );
  }
  return loaded;
}

function parseMaxLength(raw: string): number {
  const value = Number.parseFloat(raw.trim());
  if (!Number.isFinite(value) || value < 1 || value > 2 ** 31 - 1) {
    return 0;
  }
  return Math.trunc(value);
}

/**
 * The names of the sheets the options leave out. A list that names every sheet is ignored: the
 * sheets it left may be gone from a new version of the workbook, which would lose all its strings.
 */
export function skippedXlsxSheets(
  workbook: XlsxWorkbook,
  options: XlsxImportOptions | undefined,
): ReadonlySet<string> {
  const named = new Set(options?.skippedSheets);
  return workbook.sheets.every((sheet) => named.has(sheet.name)) ? new Set() : named;
}

/**
 * Lists `locale` entries in sheet, row, and column order, with layouts chosen by
 * `sourceLocale`. Multilingual sheets read the locale column with source-derived keys;
 * a sheet without that column contributes nothing. With `headersFooters`, each sheet's page
 * headers and footers follow its cells. They have no column per language, so they are read in
 * place for any locale, from a workbook loaded with them. A skipped sheet has no entries, but its
 * rows keep their keys, so that skipping it never changes the keys of another sheet.
 */
export function readXlsxEntries(
  workbook: XlsxWorkbook,
  sourceLocale: string | null | undefined,
  locale: string,
  options?: XlsxImportOptions,
): XlsxEntry[] {
  const source = sourceLocale?.trim() ? sourceLocale : locale;
  const seenKeys = new Set<string>();
  const skipped = skippedXlsxSheets(workbook, options);
  return workbook.sheets.flatMap((sheet) => {
    const entries = sheetCellEntries(sheet, source, locale, options, seenKeys);
    if (skipped.has(sheet.name)) {
      return [];
    }
    return options?.headersFooters
      ? [...entries, ...sheet.headersFooters.map((entry) => ({ ...entry, cell: "" }))]
      : entries;
  });
}

function sheetCellEntries(
  sheet: XlsxSheet,
  source: string,
  locale: string,
  options: XlsxImportOptions | undefined,
  seenKeys: Set<string>,
): XlsxEntry[] {
  let sourceColumn = xlsxLocaleColumn(sheet.columns, source);
  let keyColumn = sheet.columns.key;
  let commentColumn = sheet.columns.comment;
  let maxLengthColumn = sheet.columns.maxLength;
  const scheme = xlsxSchemeActive(options);
  if (options?.columns?.source != null) {
    sourceColumn = options.columns.source;
  }
  if (options?.columns?.identifier != null) {
    keyColumn = options.columns.identifier;
  }
  if (options?.columns?.context != null) {
    commentColumn = options.columns.context;
  }
  if (options?.columns?.maxLength != null) {
    maxLengthColumn = options.columns.maxLength;
  }
  if (sourceColumn < 0) {
    return cellLayoutEntries(sheet);
  }
  const column =
    !scheme && !sameXlsxLocale(locale, source)
      ? xlsxLocaleColumn(sheet.columns, locale, [sourceColumn])
      : sourceColumn;
  if (column < 0) {
    return [];
  }
  const entries: XlsxEntry[] = [];
  const firstRow =
    scheme || options?.firstLineContainsHeader === false ? xlsxFirstDataRow(options) : 1;
  for (let row = firstRow; row < sheet.rowCount; row += 1) {
    if (!isTranslatableXlsxCell(sheet, row, column)) {
      continue;
    }
    let key = scheme ? "" : (sheet.rowKeys.get(row) ?? "");
    if (!key) {
      key = xlsxMetaValue(sheet.rows, sheet.mergedCells, row, keyColumn, firstRow).trim();
      if (!key || seenKeys.has(key)) {
        key = uniqueXlsxRowKey(seenKeys, sheet.name, row);
      }
      seenKeys.add(key);
    }
    entries.push({
      key,
      text: xlsxCellValue(sheet, row, column),
      sheet: sheet.name,
      cell: xlsxCellAddress(row, column),
      comment: xlsxMetaValue(sheet.rows, sheet.mergedCells, row, commentColumn, firstRow).trim(),
      maxLength: parseMaxLength(
        xlsxMetaValue(sheet.rows, sheet.mergedCells, row, maxLengthColumn, firstRow),
      ),
    });
  }
  return entries;
}

function cellLayoutEntries(sheet: XlsxSheet): XlsxEntry[] {
  const entries: XlsxEntry[] = [];
  const rowIndexes = [...sheet.rows.keys()].toSorted((left, right) => left - right);
  for (const row of rowIndexes) {
    const columns = [...(sheet.rows.get(row)?.keys() ?? [])].toSorted(
      (left, right) => left - right,
    );
    for (const column of columns) {
      if (!isTranslatableXlsxCell(sheet, row, column)) {
        continue;
      }
      const cell = xlsxCellAddress(row, column);
      entries.push({
        key: `${sheet.name}${XLSX_SHEET_SEPARATOR}${cell}`,
        text: xlsxCellValue(sheet, row, column),
        sheet: sheet.name,
        cell,
        comment: "",
        maxLength: 0,
      });
    }
  }
  return entries;
}
