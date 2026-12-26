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
import type JSZip from "jszip";
import * as XLSX from "xlsx";

import { err, fromThrowableAsync, isErr, ok, type Result } from "@/lib/primitives/result/results";

import { xlsxLocaleColumn, xlsxMappedTargetColumn } from "./xlsx-columns";
import {
  isTranslatableXlsxCell,
  loadXlsxWorkbook,
  MAX_COLUMN_INDEX,
  readXlsxEntries,
  XLSX_SHEET_SEPARATOR,
  type XlsxCell,
  type XlsxEntry,
  type XlsxImportOptions,
  type XlsxSheet,
  type XlsxWorkbookError,
} from "./xlsx-workbook";

// Mirrors MarshalXLSX in internal/i18n/translationfileparser/xlsx_parser.go. Values are
// written as inline strings into the sheet XML of the template; every other part of the
// package (shared strings, styles, drawings, formulas) is carried over untouched.

type CellWrite = {
  row: number;
  column: number;
  text: string;
  /** Copy the `s` style of this column's cell in the same row. */
  styleFromColumn?: number;
};

type SheetPatch = {
  writes: CellWrite[];
  /** A target column appended after the last used column, and the column it copies. */
  appended?: { column: number; sourceColumn: number };
};

type ParsedCell = { column: number; attributes: string; raw: string };
type ParsedRow = {
  number: number;
  attributes: string;
  cells: ParsedCell[];
  selfClosing: boolean;
  modified: boolean;
};

const WORKBOOK_PART_FALLBACK = "xl/workbook.xml";
const ROOT_RELS_PART = "_rels/.rels";
const OFFICE_DOCUMENT_RELATIONSHIP_SUFFIX = "/officeDocument";
const ATTRIBUTE_BODY = String.raw`(?:"[^"]*"|'[^']*'|[^>"'])*?`;
const XML_ENTITY_PATTERN = /&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g;
const XML_NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
// oxlint-disable-next-line no-control-regex
const INVALID_XML_CHAR_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
/** ST_Xstring decodes `_xHHHH_`; a literal match must escape its leading underscore. */
const XSTRING_ESCAPE_PATTERN = /_(x[0-9A-Fa-f]{4}_)/g;
/** Go refuses to read workbooks with more blank cells before used ones (xlsxMaxBlankCells). */
const MAX_BLANK_CELLS = 5_000_000;
const CELL_REFERENCE_PATTERN = /^([A-Z]{1,3})([1-9]\d*)$/;

function attributeValue(attributes: string, name: string): string | null {
  const pattern = new RegExp(String.raw`(?:^|\s)${name}\s*=\s*(?:"([^"]*)"|'([^']*)')`);
  const match = pattern.exec(attributes);
  return match ? decodeXmlEntities(match[1] ?? match[2] ?? "") : null;
}

function withoutAttribute(attributes: string, name: string): string {
  return attributes.replace(new RegExp(String.raw`\s+${name}\s*=\s*(?:"[^"]*"|'[^']*')`, "g"), "");
}

function decodeXmlEntities(value: string): string {
  return value.replace(XML_ENTITY_PATTERN, (match, decimal, hex, named) => {
    if (decimal) return String.fromCodePoint(Number.parseInt(decimal, 10));
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    return XML_NAMED_ENTITIES[named] ?? match;
  });
}

function escapeXmlText(value: string): string {
  return value
    .replace(INVALID_XML_CHAR_PATTERN, "")
    .replace(XSTRING_ESCAPE_PATTERN, "_x005F_$1")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r/g, "&#13;");
}

function escapeXmlAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function resolvePartPath(baseDirectory: string, target: string): string {
  if (target.startsWith("/")) {
    return target.slice(1);
  }
  const segments = baseDirectory ? baseDirectory.split("/") : [];
  for (const part of target.split("/")) {
    if (part === "..") segments.pop();
    else if (part && part !== ".") segments.push(part);
  }
  return segments.join("/");
}

function relationshipTargets(relsXml: string): Map<string, { target: string; type: string }> {
  const out = new Map<string, { target: string; type: string }>();
  const pattern = new RegExp(String.raw`<(?:[\w.-]+:)?Relationship\b(${ATTRIBUTE_BODY})\/?>`, "g");
  for (const match of relsXml.matchAll(pattern)) {
    const attributes = match[1] ?? "";
    const id = attributeValue(attributes, "Id");
    const target = attributeValue(attributes, "Target");
    if (id && target) {
      out.set(id, { target, type: attributeValue(attributes, "Type") ?? "" });
    }
  }
  return out;
}

/** Maps sheet names to their worksheet part paths through the workbook relationships. */
async function worksheetPartsByName(zip: JSZip): Promise<Map<string, string>> {
  let workbookPart = WORKBOOK_PART_FALLBACK;
  const rootRels = await zip.file(ROOT_RELS_PART)?.async("string");
  if (rootRels) {
    for (const relationship of relationshipTargets(rootRels).values()) {
      if (relationship.type.endsWith(OFFICE_DOCUMENT_RELATIONSHIP_SUFFIX)) {
        workbookPart = resolvePartPath("", relationship.target);
        break;
      }
    }
  }
  const slash = workbookPart.lastIndexOf("/");
  const workbookDirectory = slash === -1 ? "" : workbookPart.slice(0, slash);
  const workbookFile = slash === -1 ? workbookPart : workbookPart.slice(slash + 1);
  const relsPart = `${workbookDirectory ? `${workbookDirectory}/` : ""}_rels/${workbookFile}.rels`;

  const [workbookXml, workbookRels] = await Promise.all([
    zip.file(workbookPart)?.async("string"),
    zip.file(relsPart)?.async("string"),
  ]);
  const parts = new Map<string, string>();
  if (!workbookXml || !workbookRels) {
    return parts;
  }
  const targets = relationshipTargets(workbookRels);
  const sheetPattern = new RegExp(String.raw`<(?:[\w.-]+:)?sheet\b(${ATTRIBUTE_BODY})\/?>`, "g");
  for (const match of workbookXml.matchAll(sheetPattern)) {
    const attributes = match[1] ?? "";
    const name = attributeValue(attributes, "name");
    const relationshipId = /(?:^|\s)[\w.-]+:id\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attributes);
    const target = targets.get(relationshipId?.[1] ?? relationshipId?.[2] ?? "");
    if (name && target) {
      parts.set(name, resolvePartPath(workbookDirectory, target.target));
    }
  }
  return parts;
}

function cellWritesForCellLayout(
  sheet: XlsxSheet,
  values: Readonly<Record<string, string>>,
): CellWrite[] {
  const prefix = `${sheet.name}${XLSX_SHEET_SEPARATOR}`;
  const writes: CellWrite[] = [];
  for (const [key, value] of Object.entries(values)) {
    if (!key.startsWith(prefix) || !value) {
      continue;
    }
    const reference = key.slice(prefix.length);
    if (reference.includes(XLSX_SHEET_SEPARATOR) || !CELL_REFERENCE_PATTERN.test(reference)) {
      continue;
    }
    const { r, c } = XLSX.utils.decode_cell(reference);
    if (isTranslatableXlsxCell(sheet, r, c)) {
      writes.push({ row: r, column: c, text: value });
    }
  }
  return writes;
}

/** Writes for a sheet whose strings have no column per language: each value replaces its source cell. */
function cellWritesForSourceColumn(
  rowKeys: ReadonlyMap<number, string>,
  values: Readonly<Record<string, string>>,
  sourceColumn: number,
): CellWrite[] {
  const writes: CellWrite[] = [];
  for (const [row, key] of rowKeys) {
    const value = values[key];
    if (value) {
      writes.push({ row, column: sourceColumn, text: value });
    }
  }
  return writes;
}

/**
 * Writes for a sheet whose import settings map the target locale to a column. Existing cells
 * there are kept when a row has no translation, and formulas are never overwritten.
 */
function cellWritesForMappedColumn(
  sheet: XlsxSheet,
  rowKeys: ReadonlyMap<number, string>,
  values: Readonly<Record<string, string>>,
  targetColumn: number,
): CellWrite[] {
  const writes: CellWrite[] = [];
  for (const [row, key] of rowKeys) {
    const value = values[key];
    if (!value || sheet.rows.get(row)?.get(targetColumn)?.hasFormula) {
      continue;
    }
    writes.push({ row, column: targetColumn, text: value });
  }
  return writes;
}

/** Columns the import settings read keys, source text, context or length limits from. */
function settingsRoleColumns(options: XlsxImportOptions | undefined): number[] {
  const columns = options?.columns;
  return [columns?.identifier, columns?.source, columns?.context, columns?.maxLength].filter(
    (column): column is number => column != null && column >= 0,
  );
}

/**
 * Columns of a sheet that never receive a translation: the source, key, context and limit
 * columns the settings map, and those its first row names unless the settings say the first
 * row is data. Mirrors `xlsxReadColumns.roleColumns` in Go.
 */
function sheetRoleColumns(
  sheet: XlsxSheet,
  sourceColumn: number,
  options: XlsxImportOptions | undefined,
): number[] {
  const header = options?.firstLineContainsHeader !== false;
  const columns = options?.columns;
  return [
    columns?.source ?? (header ? sourceColumn : -1),
    columns?.identifier ?? (header ? sheet.columns.key : -1),
    columns?.context ?? (header ? sheet.columns.comment : -1),
    columns?.maxLength ?? (header ? sheet.columns.maxLength : -1),
  ].filter((column) => column >= 0);
}

/** Row keys of each sheet as its import settings key them, by zero-based row. */
function settingsRowKeys(entries: readonly XlsxEntry[]): Map<string, Map<number, string>> {
  const bySheet = new Map<string, Map<number, string>>();
  for (const entry of entries) {
    let rows = bySheet.get(entry.sheet);
    if (!rows) {
      rows = new Map();
      bySheet.set(entry.sheet, rows);
    }
    rows.set(XLSX.utils.decode_cell(entry.cell).r, entry.key);
  }
  return bySheet;
}

/** Blank cells before used ones, counted as Go does for a whole workbook. */
type BlankCells = { count: number };

/** One past the last cell with a value in a row. */
function usedRowLength(row: ReadonlyMap<number, XlsxCell> | undefined): number {
  let length = 0;
  for (const [column, cell] of row ?? []) {
    if (cell.value !== "") {
      length = Math.max(length, column + 1);
    }
  }
  return length;
}

function countBlankCells(sheets: readonly XlsxSheet[]): BlankCells {
  let count = 0;
  for (const sheet of sheets) {
    for (let index = 0; index < sheet.rowCount; index += 1) {
      const row = sheet.rows.get(index);
      const length = usedRowLength(row);
      const used = [...(row?.values() ?? [])].filter((cell) => cell.value !== "").length;
      count += length === 0 ? 1 : length - used;
    }
  }
  return { count };
}

/**
 * Where a column for another language is added: after the used columns and after the merged
 * ranges that would hide its header or a translation. It does not go so far to the right that
 * the blank cells before it make Go refuse to read the workbook again.
 */
function newTargetColumn(sheet: XlsxSheet, sourceColumn: number, blankCells: BlankCells): number {
  const isWritten = (row: number) =>
    row === 0 || Boolean(sheet.rows.get(row)?.get(sourceColumn)?.value);
  let writtenRows = 0;
  let usedCells = 0;
  for (let row = 0; row < sheet.rowCount; row += 1) {
    if (isWritten(row)) {
      writtenRows += 1;
      usedCells += usedRowLength(sheet.rows.get(row));
    }
  }
  const blankCellsWith = (column: number) => blankCells.count + writtenRows * column - usedCells;
  const column = sheet.mergedCells.freeColumn(
    sheet.columnCount,
    sheet.rowCount,
    isWritten,
    (candidate) => candidate <= MAX_COLUMN_INDEX && blankCellsWith(candidate) <= MAX_BLANK_CELLS,
  );
  blankCells.count = blankCellsWith(column);
  return column;
}

function cellWritesForRows(
  sheet: XlsxSheet,
  values: Readonly<Record<string, string>>,
  sourceColumn: number,
  targetLocale: string,
  blankCells: BlankCells,
  rowKeys: ReadonlyMap<number, string> = sheet.rowKeys,
): SheetPatch {
  let targetColumn = xlsxLocaleColumn(sheet.columns, targetLocale, [sourceColumn]);
  const writes: CellWrite[] = [];
  let appended: SheetPatch["appended"];
  if (targetColumn < 0) {
    targetColumn = newTargetColumn(sheet, sourceColumn, blankCells);
    if (targetColumn > MAX_COLUMN_INDEX) {
      return { writes };
    }
    appended = { column: targetColumn, sourceColumn };
    writes.push({
      row: 0,
      column: targetColumn,
      text: targetLocale.trim(),
      styleFromColumn: sourceColumn,
    });
  }
  for (let row = 1; row < sheet.rowCount; row += 1) {
    // Only rows the reader takes a string from: a key the file no longer has may still hold
    // a translation.
    const key = isTranslatableXlsxCell(sheet, row, sourceColumn) ? rowKeys.get(row) : undefined;
    const value = key ? values[key] : undefined;
    const existing = sheet.rows.get(row)?.get(targetColumn);
    if (existing?.hasFormula) {
      continue;
    }
    if (value) {
      writes.push({
        row,
        column: targetColumn,
        text: value,
        ...(appended ? { styleFromColumn: sourceColumn } : {}),
      });
      continue;
    }
    if (!appended && existing) {
      writes.push({ row, column: targetColumn, text: "" });
    }
  }
  return { writes, appended };
}

function parseRows(inner: string, prefix: string): ParsedRow[] {
  const rowPattern = new RegExp(
    String.raw`<${prefix}row\b(${ATTRIBUTE_BODY})(?:\/>|>([\s\S]*?)<\/${prefix}row>)`,
    "g",
  );
  const cellPattern = new RegExp(
    String.raw`<${prefix}c\b(${ATTRIBUTE_BODY})(?:\/>|>([\s\S]*?)<\/${prefix}c>)`,
    "g",
  );
  const rows: ParsedRow[] = [];
  let previousRow = 0;
  for (const rowMatch of inner.matchAll(rowPattern)) {
    let attributes = rowMatch[1] ?? "";
    const declared = Number.parseInt(attributeValue(attributes, "r") ?? "", 10);
    const number = Number.isFinite(declared) && declared > 0 ? declared : previousRow + 1;
    previousRow = number;
    if (attributeValue(attributes, "r") === null) {
      attributes = ` r="${number}"${attributes}`;
    }
    const cells: ParsedCell[] = [];
    let previousColumn = -1;
    for (const cellMatch of (rowMatch[2] ?? "").matchAll(cellPattern)) {
      let cellAttributes = cellMatch[1] ?? "";
      const reference = attributeValue(cellAttributes, "r");
      const column = reference ? XLSX.utils.decode_cell(reference).c : previousColumn + 1;
      previousColumn = column;
      let raw = cellMatch[0];
      if (!reference) {
        const address = XLSX.utils.encode_cell({ r: number - 1, c: column });
        cellAttributes = ` r="${address}"${cellAttributes}`;
        raw = raw.replace(new RegExp(String.raw`^<${prefix}c\b`), `<${prefix}c r="${address}"`);
      }
      cells.push({ column, attributes: cellAttributes, raw });
    }
    rows.push({
      number,
      attributes,
      cells,
      selfClosing: rowMatch[2] === undefined,
      modified: false,
    });
  }
  return rows;
}

function inlineStringCell(prefix: string, address: string, style: string | null, text: string) {
  const styleAttribute = style && style !== "0" ? ` s="${escapeXmlAttribute(style)}"` : "";
  return `<${prefix}c r="${address}"${styleAttribute} t="inlineStr"><${prefix}is><${prefix}t xml:space="preserve">${escapeXmlText(text)}</${prefix}t></${prefix}is></${prefix}c>`;
}

function applyWritesToRows(rows: ParsedRow[], writes: readonly CellWrite[], prefix: string) {
  const rowsByNumber = new Map(rows.map((row) => [row.number, row]));
  const originalStyles = new Map<string, string | null>();
  for (const row of rows) {
    for (const cell of row.cells) {
      originalStyles.set(`${row.number}:${cell.column}`, attributeValue(cell.attributes, "s"));
    }
  }

  for (const write of writes) {
    const number = write.row + 1;
    let row = rowsByNumber.get(number);
    if (write.text === "") {
      if (!row) {
        continue;
      }
      const existingIndex = row.cells.findIndex((cell) => cell.column === write.column);
      if (existingIndex === -1) {
        continue;
      }
      row.modified = true;
      const style = originalStyles.get(`${number}:${write.column}`) ?? null;
      if (style && style !== "0") {
        const address = XLSX.utils.encode_cell({ r: write.row, c: write.column });
        row.cells[existingIndex] = {
          column: write.column,
          attributes: "",
          raw: `<${prefix}c r="${address}" s="${escapeXmlAttribute(style)}"/>`,
        };
      } else {
        row.cells.splice(existingIndex, 1);
      }
      continue;
    }
    if (!row) {
      row = { number, attributes: ` r="${number}"`, cells: [], selfClosing: false, modified: true };
      rowsByNumber.set(number, row);
      rows.push(row);
    }
    row.modified = true;
    const address = XLSX.utils.encode_cell({ r: write.row, c: write.column });
    const existingIndex = row.cells.findIndex((cell) => cell.column === write.column);
    const copiedStyle =
      write.styleFromColumn === undefined
        ? null
        : (originalStyles.get(`${number}:${write.styleFromColumn}`) ?? null);
    const ownStyle = originalStyles.get(`${number}:${write.column}`) ?? null;
    const cell: ParsedCell = {
      column: write.column,
      attributes: "",
      raw: inlineStringCell(prefix, address, copiedStyle ?? ownStyle, write.text),
    };
    if (existingIndex === -1) {
      row.cells.push(cell);
    } else {
      row.cells[existingIndex] = cell;
    }
  }

  rows.sort((left, right) => left.number - right.number);
  for (const row of rows) {
    if (row.modified) {
      row.cells.sort((left, right) => left.column - right.column);
      row.attributes = withoutAttribute(row.attributes, "spans");
      row.selfClosing = false;
    }
  }
}

function serializeRows(rows: readonly ParsedRow[], prefix: string): string {
  return rows
    .map((row) =>
      row.selfClosing && row.cells.length === 0
        ? `<${prefix}row${row.attributes}/>`
        : `<${prefix}row${row.attributes}>${row.cells.map((cell) => cell.raw).join("")}</${prefix}row>`,
    )
    .join("");
}

function expandDimension(xml: string, prefix: string, writes: readonly CellWrite[]): string {
  const pattern = new RegExp(String.raw`<${prefix}dimension\b(${ATTRIBUTE_BODY})\/>`);
  const match = pattern.exec(xml);
  if (!match) {
    return xml;
  }
  const reference = attributeValue(match[1] ?? "", "ref");
  if (!reference) {
    return xml;
  }
  const range = XLSX.utils.decode_range(reference);
  for (const write of writes) {
    range.s.r = Math.min(range.s.r, write.row);
    range.s.c = Math.min(range.s.c, write.column);
    range.e.r = Math.max(range.e.r, write.row);
    range.e.c = Math.max(range.e.c, write.column);
  }
  return xml.replace(pattern, `<${prefix}dimension ref="${XLSX.utils.encode_range(range)}"/>`);
}

function copyColumnWidth(
  xml: string,
  prefix: string,
  appended: NonNullable<SheetPatch["appended"]>,
): string {
  const colsPattern = new RegExp(String.raw`<${prefix}cols\b[^>]*>([\s\S]*?)<\/${prefix}cols>`);
  const colsMatch = colsPattern.exec(xml);
  if (!colsMatch) {
    return xml;
  }
  const colPattern = new RegExp(String.raw`<${prefix}col\b(${ATTRIBUTE_BODY})\/>`, "g");
  const definitions = [...(colsMatch[1] ?? "").matchAll(colPattern)].map((match) => {
    const attributes = match[1] ?? "";
    return {
      raw: match[0],
      min: Number.parseInt(attributeValue(attributes, "min") ?? "0", 10),
      max: Number.parseInt(attributeValue(attributes, "max") ?? "0", 10),
      width: attributeValue(attributes, "width"),
    };
  });
  const sourceNumber = appended.sourceColumn + 1;
  const targetNumber = appended.column + 1;
  const source = definitions.find((col) => col.min <= sourceNumber && sourceNumber <= col.max);
  const covered = definitions.some((col) => col.min <= targetNumber && targetNumber <= col.max);
  if (!source?.width || covered) {
    return xml;
  }
  const added = {
    raw: `<${prefix}col min="${targetNumber}" max="${targetNumber}" width="${escapeXmlAttribute(source.width)}" customWidth="1"/>`,
    min: targetNumber,
    max: targetNumber,
    width: source.width,
  };
  const sorted = [...definitions, added].toSorted((left, right) => left.min - right.min);
  const openTag = /^<[^>]*>/.exec(colsMatch[0])?.[0] ?? `<${prefix}cols>`;
  return xml.replace(
    colsPattern,
    `${openTag}${sorted.map((col) => col.raw).join("")}</${prefix}cols>`,
  );
}

export function patchWorksheetXml(xml: string, patch: SheetPatch): string {
  if (patch.writes.length === 0) {
    return xml;
  }
  const sheetData = new RegExp(
    String.raw`<((?:[\w.-]+:)?)sheetData\b(${ATTRIBUTE_BODY})(?:\/>|>([\s\S]*?)<\/\1sheetData>)`,
  ).exec(xml);
  if (!sheetData) {
    return xml;
  }
  const prefix = sheetData[1] ?? "";
  const rows = parseRows(sheetData[3] ?? "", prefix);
  applyWritesToRows(rows, patch.writes, prefix);
  const replacement = `<${prefix}sheetData${sheetData[2] ?? ""}>${serializeRows(rows, prefix)}</${prefix}sheetData>`;
  let patched =
    xml.slice(0, sheetData.index) + replacement + xml.slice(sheetData.index + sheetData[0].length);
  patched = expandDimension(patched, prefix, patch.writes);
  return patch.appended ? copyColumnWidth(patched, prefix, patch.appended) : patched;
}

/**
 * Writes `values` into a copy of `template`. Multilingual sheets receive values in the
 * `targetLocale` column, appended after the last used column, and after merged ranges that
 * would hide it, when row 1 has none.
 * Non-formula cells in an existing target column are cleared when no ready value is
 * supplied, so stale or unapproved text does not survive a patch of the original
 * workbook. Cell-layout sheets receive values in place of the source text. Empty
 * values, unknown keys, and formula cells are skipped there.
 *
 * When the import settings map `targetLocale` to a column (`columns.targets`), with or without
 * a source column, values go into that column on every sheet that has a source column, and the
 * source, key, context and limit columns (mapped or named by the first row) are never written.
 * Otherwise a workbook whose import settings name a source column is keyed by those settings:
 * a sheet whose first row is a header naming the source language in that column still gets a
 * column per language, and in any other sheet each value replaces the source cell its key was
 * read from.
 */
export async function applyXlsxTranslations(input: {
  template: Uint8Array;
  values: Readonly<Record<string, string>>;
  sourceLocale: string | null | undefined;
  targetLocale: string;
  importOptions?: XlsxImportOptions;
}): Promise<Result<Buffer, XlsxWorkbookError>> {
  const workbook = await loadXlsxWorkbook(input.template);
  if (isErr(workbook)) {
    return workbook;
  }
  const zip = workbook.value.archive;
  const parts = await worksheetPartsByName(zip);
  const sourceLocale = input.sourceLocale?.trim() ? input.sourceLocale : input.targetLocale;
  // Ingest falls back to the default keys when the settings read no string at all.
  const settingsSourceColumn = input.importOptions?.columns?.source ?? null;
  const mappedTargetColumn = xlsxMappedTargetColumn(
    input.importOptions?.columns?.targets,
    input.targetLocale,
  );
  // A mapped target column applies with or without a mapped source column, as in Go.
  const settingsEntries =
    settingsSourceColumn === null && mappedTargetColumn < 0
      ? []
      : readXlsxEntries(workbook.value, sourceLocale, sourceLocale, input.importOptions);
  const settingsKeys = settingsEntries.length > 0 ? settingsRowKeys(settingsEntries) : null;
  // A target mapped onto the source, key, context or limit column would overwrite it.
  if (
    mappedTargetColumn >= 0 &&
    settingsRoleColumns(input.importOptions).includes(mappedTargetColumn)
  ) {
    return err({ code: "invalid_xlsx" });
  }

  const blankCells = countBlankCells(workbook.value.sheets);
  for (const sheet of workbook.value.sheets) {
    const sourceColumn = xlsxLocaleColumn(sheet.columns, sourceLocale);
    const readSourceColumn = settingsSourceColumn ?? sourceColumn;
    let patch: SheetPatch;
    if (settingsKeys && mappedTargetColumn >= 0 && readSourceColumn >= 0) {
      if (sheetRoleColumns(sheet, sourceColumn, input.importOptions).includes(mappedTargetColumn)) {
        return err({ code: "invalid_xlsx" });
      }
      const rowKeys = settingsKeys.get(sheet.name) ?? new Map<number, string>();
      patch = {
        writes: cellWritesForMappedColumn(sheet, rowKeys, input.values, mappedTargetColumn),
      };
    } else if (settingsKeys && settingsSourceColumn !== null) {
      const rowKeys = settingsKeys.get(sheet.name) ?? new Map<number, string>();
      const firstRowNamesLanguages =
        input.importOptions?.firstLineContainsHeader !== false &&
        sourceColumn === settingsSourceColumn;
      patch = firstRowNamesLanguages
        ? cellWritesForRows(
            sheet,
            input.values,
            sourceColumn,
            input.targetLocale,
            blankCells,
            rowKeys,
          )
        : { writes: cellWritesForSourceColumn(rowKeys, input.values, settingsSourceColumn) };
    } else if (sourceColumn < 0) {
      patch = { writes: cellWritesForCellLayout(sheet, input.values) };
    } else {
      patch = cellWritesForRows(sheet, input.values, sourceColumn, input.targetLocale, blankCells);
    }
    const partPath = parts.get(sheet.name);
    const part = partPath ? zip.file(partPath) : null;
    if (!partPath || !part || patch.writes.length === 0) {
      continue;
    }
    const xml = await fromThrowableAsync(part.async("string"));
    if (isErr(xml)) {
      return err({ code: "invalid_xlsx" });
    }
    // Keep the part's timestamp so the same translations always produce the same bytes;
    // content sync diffs generated workbooks against the repository.
    zip.file(partPath, patchWorksheetXml(xml.value, patch), {
      date: part.date,
      createFolders: false,
    });
  }

  const generated = await fromThrowableAsync(
    zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
  );
  return isErr(generated) ? err({ code: "invalid_xlsx" }) : ok(generated.value);
}
