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
import { csvText, serializeCsvRows } from "@/lib/csv/serialize-csv-rows";
import { DAY_MS, zoneOffsetMs } from "@/lib/time-zone/calendar-day";

/** A cell of a table to download. Null is an empty cell. */
export type SpreadsheetCell =
  | string
  | number
  | null
  /** 0.5 is 50%. */
  | { type: "percent"; value: number }
  /** An instant. The file has the day and time in `timeZone`, because a spreadsheet has no zones. */
  | { type: "time"; value: string; timeZone: string }
  /** `YYYY-MM-DD` */
  | { type: "day"; value: string }
  | { type: "link"; href: string };

export type SpreadsheetFormat = "csv" | "xlsx";

/** The table's name, its headings and its rows. */
export type Spreadsheet = {
  name: string;
  headings: readonly string[];
  rows: readonly (readonly SpreadsheetCell[])[];
};

const DAY_FORMAT = "yyyy-mm-dd";
const TIME_FORMAT = "yyyy-mm-dd hh:mm";
/** Days from the first day of a spreadsheet, December 30, 1899, to January 1, 1970. */
const SPREADSHEET_EPOCH_DAYS = 25_569;
const MINUTE_MS = 60_000;
/** In characters. */
const COLUMN_WIDTH = { min: 10, max: 60 };
/** What Excel allows in one cell. */
const MAX_CELL_LENGTH = 32_767;

/** The day and time that a clock in the zone shows, as if it were UTC. Null when it is no time. */
function clockTime({ value, timeZone }: { value: string; timeZone: string }) {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return null;
  return Math.floor((at + zoneOffsetMs(at, timeZone)) / MINUTE_MS) * MINUTE_MS;
}

function csvCell(cell: SpreadsheetCell): string {
  if (cell === null) return "";
  if (typeof cell === "string") return csvText(cell);
  if (typeof cell === "number") return String(cell);
  switch (cell.type) {
    case "percent":
      return `${Math.round(cell.value * 100)}%`;
    case "time": {
      const clock = clockTime(cell);
      return clock === null ? "" : new Date(clock).toISOString().slice(0, 16).replace("T", " ");
    }
    case "day":
      return csvText(cell.value);
    case "link":
      return csvText(cell.href);
  }
}

function csvBlob({ headings, rows }: Spreadsheet) {
  const text = serializeCsvRows([headings.map(csvText), ...rows.map((row) => row.map(csvCell))]);
  // The byte order mark tells spreadsheets that it is UTF-8.
  return new Blob([`\uFEFF${text}\n`], { type: "text/csv;charset=utf-8" });
}

/** The cell as SheetJS takes it. Text is never read as a formula. */
function xlsxCell(cell: SpreadsheetCell) {
  if (cell === null) return null;
  if (typeof cell === "string") return { t: "s", v: cell.slice(0, MAX_CELL_LENGTH) };
  if (typeof cell === "number") return { t: "n", v: cell };
  switch (cell.type) {
    case "percent":
      return { t: "n", v: cell.value, z: "0%" };
    case "time": {
      const clock = clockTime(cell);
      if (clock === null) return null;
      return { t: "n", v: clock / DAY_MS + SPREADSHEET_EPOCH_DAYS, z: TIME_FORMAT };
    }
    case "day": {
      const day = Date.parse(cell.value);
      if (Number.isNaN(day)) return { t: "s", v: cell.value };
      return { t: "n", v: day / DAY_MS + SPREADSHEET_EPOCH_DAYS, z: DAY_FORMAT };
    }
    case "link":
      return { t: "s", v: cell.href, l: { Target: cell.href } };
  }
}

async function xlsxBlob({ name, headings, rows }: Spreadsheet) {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet([
    headings.map((heading) => ({ t: "s", v: heading })),
    ...rows.map((row) => row.map(xlsxCell)),
  ]);
  sheet["!cols"] = headings.map((heading, column) => {
    const longest = rows.reduce(
      (length, row) => Math.max(length, csvCell(row[column] ?? null).length),
      heading.length,
    );
    return { wch: Math.min(Math.max(longest + 1, COLUMN_WIDTH.min), COLUMN_WIDTH.max) };
  });
  if (sheet["!ref"]) sheet["!autofilter"] = { ref: sheet["!ref"] };
  const workbook = XLSX.utils.book_new();
  // Excel refuses these signs in the name of a sheet, and more than 31 characters.
  const sheetName = name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/** A table as a file for a spreadsheet: dates and numbers in Excel stay dates and numbers. */
export async function spreadsheetBlob(table: Spreadsheet, format: SpreadsheetFormat) {
  return format === "csv" ? csvBlob(table) : xlsxBlob(table);
}
