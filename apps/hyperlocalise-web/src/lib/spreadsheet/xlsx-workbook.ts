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
 * Excel files with a little formatting. SheetJS writes no fonts or fills in the edition we use, but
 * it does write number formats. So a cell that should look different gets a number format of its own
 * that changes nothing, and in the finished file that format gets the font and the fill.
 */

export const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export type XlsxLook = "heading" | "bold" | "good" | "bad";

/** A cell as SheetJS takes it. Text is never read as a formula. Null is an empty cell. */
export type XlsxCell = {
  t: "s" | "n";
  v: string | number;
  /** A number format. A cell with a look has none of its own. */
  z?: string;
  l?: { Target: string };
  look?: XlsxLook;
} | null;

export type XlsxSheet = {
  name: string;
  rows: readonly (readonly XlsxCell[])[];
  /** In characters, by column. */
  widths?: readonly number[];
  /** The first row is headings: it can filter the rows and stays in view. */
  isTable?: boolean;
};

/** What Excel allows in one cell, and in the name of a sheet. */
const MAX_CELL_LENGTH = 32_767;
const MAX_SHEET_NAME_LENGTH = 31;

/** Large numbers with commas, the others as they are. */
const NUMBERS = "[>=1000]#,##0;[<0]-General;General";

/** The words of our status colors on white, as in emails. */
const LOOKS: Record<XlsxLook, { format: string; color?: string; fill?: string }> = {
  heading: { format: `${NUMBERS};@""`, fill: "FFF1F2F3" },
  bold: { format: `${NUMBERS};@` },
  good: { format: `${NUMBERS};""@`, color: "FF0F7A33" },
  bad: { format: `${NUMBERS};""@""`, color: "FFD3121F" },
};

export function textCell(text: string, look?: XlsxLook): XlsxCell {
  return { t: "s", v: text.slice(0, MAX_CELL_LENGTH), ...(look ? { look } : {}) };
}

export function numberCell(value: number, look?: XlsxLook): XlsxCell {
  return { t: "n", v: value, ...(look ? { look } : { z: NUMBERS }) };
}

function escapeXml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Adds a part to one of the lists of `styles.xml`, and answers its place in the list. */
function addToList(xml: string, list: "fonts" | "fills", part: string): [string, number] {
  let index = 0;
  const added = xml.replace(
    new RegExp(`<${list} count="(\\d+)">(.*?)</${list}>`, "s"),
    (_match, count: string, parts: string) => {
      index = Number(count);
      return `<${list} count="${index + 1}">${parts}${part}</${list}>`;
    },
  );
  return [added, index];
}

/** Gives the formats of our looks their font and fill. */
function styleLooks(stylesXml: string): string {
  let xml = stylesXml;
  for (const { format, color, fill } of Object.values(LOOKS)) {
    const formatId = xml
      .split("<numFmt ")
      .find((part) => part.includes(`formatCode="${escapeXml(format)}"`))
      ?.match(/numFmtId="(\d+)"/)?.[1];
    if (!formatId) continue;
    let fontId = 0;
    let fillId = 0;
    [xml, fontId] = addToList(
      xml,
      "fonts",
      `<font><b/><sz val="12"/><color ${color ? `rgb="${color}"` : 'theme="1"'}/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>`,
    );
    if (fill) {
      [xml, fillId] = addToList(
        xml,
        "fills",
        `<fill><patternFill patternType="solid"><fgColor rgb="${fill}"/><bgColor indexed="64"/></patternFill></fill>`,
      );
    }
    xml = xml.replace(
      `<xf numFmtId="${formatId}" fontId="0" fillId="0"`,
      `<xf numFmtId="${formatId}" fontId="${fontId}" fillId="${fillId}" applyFont="1" applyFill="1"`,
    );
  }
  return xml;
}

const FROZEN_FIRST_ROW =
  '<sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>';

export async function xlsxBytes(sheets: readonly XlsxSheet[]): Promise<Uint8Array<ArrayBuffer>> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  for (const { name, rows, widths, isTable } of sheets) {
    const sheet = XLSX.utils.aoa_to_sheet(
      rows.map((row) =>
        row.map((cell) => {
          if (!cell?.look) return cell;
          const { look, ...plain } = cell;
          return { ...plain, z: LOOKS[look].format };
        }),
      ),
    );
    if (widths) sheet["!cols"] = widths.map((wch) => ({ wch }));
    if (isTable && sheet["!ref"]) sheet["!autofilter"] = { ref: sheet["!ref"] };
    // Excel refuses these signs in the name of a sheet.
    const sheetName = name.replace(/[\\/?*[\]:]/g, " ").slice(0, MAX_SHEET_NAME_LENGTH);
    XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  }
  const written = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;

  const file = XLSX.CFB.read(new Uint8Array(written), { type: "array" });
  const edit = (path: string, change: (xml: string) => string) => {
    const entry = XLSX.CFB.find(file, path);
    if (!entry) return;
    const xml = new TextDecoder().decode(new Uint8Array(entry.content as ArrayLike<number>));
    const content = new TextEncoder().encode(change(xml));
    entry.content = content as unknown as typeof entry.content;
    entry.size = content.length;
  };
  edit("/xl/styles.xml", styleLooks);
  sheets.forEach(({ isTable }, index) => {
    if (!isTable) return;
    edit(`/xl/worksheets/sheet${index + 1}.xml`, (xml) =>
      xml.replace('<sheetView workbookViewId="0"/>', FROZEN_FIRST_ROW),
    );
  });
  const bytes = XLSX.CFB.write(file, {
    fileType: "zip",
    type: "array",
    compression: true,
  }) as ArrayLike<number>;
  return new Uint8Array(bytes);
}
