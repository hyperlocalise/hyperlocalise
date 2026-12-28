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
import { parseCsvRows } from "@/lib/csv/parse-csv-rows";

function fileExtension(filename: string) {
  return filename.slice(filename.lastIndexOf(".") + 1).toLowerCase();
}

/** How a file made of strings is shown. A format that has no look of its own shows its text. */
export type StringFileView = "table" | "subtitles" | "picture" | "document" | "text";

/** A browser can't draw a much taller page. The rest is in the file. */
export const SHOWN_ROWS_LIMIT = 50_000;
/** Reading more takes long enough to notice. */
export const SHOWN_CHARACTERS_LIMIT = 4_000_000;

export function stringFileView(filename: string): StringFileView {
  switch (fileExtension(filename)) {
    case "csv":
    case "tsv":
      return "table";
    case "srt":
    case "vtt":
    case "sbv":
      return "subtitles";
    case "svg":
      return "picture";
    case "xml":
    case "resx":
    case "resw":
    case "xlf":
    case "xlif":
    case "xliff":
    case "sdlxliff":
    case "mqxliff":
      return "document";
    default:
      return "text";
  }
}

export type Shown<Row> = { rows: Row[]; isCut: boolean };

export function firstRows<Row>(rows: Row[], isTextCut: boolean): Shown<Row> {
  return {
    rows: rows.slice(0, SHOWN_ROWS_LIMIT),
    isCut: isTextCut || rows.length > SHOWN_ROWS_LIMIT,
  };
}

/** Excel saves a CSV with semicolons where the comma is the decimal sign, as in most of Europe. */
function delimiterOf(filename: string, text: string): "," | "\t" | ";" {
  if (fileExtension(filename) === "tsv") return "\t";
  const header = text
    .slice(0, 10_000)
    .split(/\r?\n/, 1)[0]!
    .replace(/"[^"]*"/g, "");
  const count = (sign: string) => header.split(sign).length;
  if (count(";") > count(",")) return ";";
  return count("\t") > count(",") ? "\t" : ",";
}

/** The rows of a table, each as wide as the widest. */
export function tableRows(filename: string, text: string): Shown<string[]> {
  const rows = parseCsvRows(text.slice(0, SHOWN_CHARACTERS_LIMIT), delimiterOf(filename, text));
  const shown = firstRows(rows, text.length > SHOWN_CHARACTERS_LIMIT);
  const width = Math.max(0, ...shown.rows.map((row) => row.length));
  return {
    ...shown,
    rows: shown.rows.map((row) => [...row, ...Array<string>(width - row.length).fill("")]),
  };
}

const NARROWEST_COLUMN = 6;
const WIDEST_COLUMN = 20;
/** The first column names the row and stays in view, so it leaves room for the others. */
const WIDEST_FIRST_COLUMN = 12;

/** Room for the longest line in each column, in rem, within limits. Longer text wraps. */
export function columnWidths(rows: string[][]): number[] {
  return (rows[0] ?? []).map((_, column) => {
    let longest = 0;
    for (const row of rows) {
      for (const line of row[column]!.split("\n")) longest = Math.max(longest, line.length);
    }
    const widest = column === 0 ? WIDEST_FIRST_COLUMN : WIDEST_COLUMN;
    return Math.min(widest, Math.max(NARROWEST_COLUMN, longest * 0.5 + 1.5));
  });
}

export type SubtitleLine = { start: string; end: string; text: string };

const TIME = String.raw`(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}`;
const TIMING = new RegExp(String.raw`^\s*(${TIME})\s*(?:-->|,)\s*(${TIME})(?:\s|$)`);

/**
 * Leaves out tags such as `<i>` and `<v Name>`, for reading only. What is left can still hold a `<`
 * that people typed, so show it as text, never as HTML.
 */
function withoutTags(text: string) {
  return text.split(/<[^<>]*>/).join("");
}

/** The subtitles of an SRT, WebVTT or SBV file. Notes, styles and the header are left out. */
export function subtitleLines(text: string): Shown<SubtitleLine> {
  const lines: SubtitleLine[] = [];
  const blocks = text.slice(0, SHOWN_CHARACTERS_LIMIT).split(/\r?\n[^\S\n]*(?:\r?\n[^\S\n]*)+/);
  for (const block of blocks) {
    const rows = block.trim().split(/\r?\n/);
    const timingRow = rows.findIndex((row) => TIMING.test(row));
    // A subtitle has at most a number or a name above its times.
    if (timingRow < 0 || timingRow > 1) continue;
    const timing = TIMING.exec(rows[timingRow]!)!;
    lines.push({
      start: timing[1]!.replace(",", "."),
      end: timing[2]!.replace(",", "."),
      text: withoutTags(rows.slice(timingRow + 1).join("\n")),
    });
  }
  return firstRows(lines, text.length > SHOWN_CHARACTERS_LIMIT);
}

export function textLines(text: string): Shown<string> {
  const lines = text.slice(0, SHOWN_CHARACTERS_LIMIT).split(/\r?\n/);
  if (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return firstRows(lines, text.length > SHOWN_CHARACTERS_LIMIT);
}
