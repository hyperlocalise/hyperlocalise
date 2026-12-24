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
 * The bilingual files a reviewer works on outside the app: reads the targets of a CSV, Word or TMX
 * download, changes some, and saves the file as Excel, Word or a translation tool does.
 */
import JSZip from "jszip";
import { expect } from "vite-plus/test";
import * as XLSX from "xlsx";

export type ReviewFormat = "CSV" | "DOCX" | "TMX";

export const REVIEW_FILE_TYPES: Record<ReviewFormat, string> = {
  CSV: "text/csv",
  DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  TMX: "application/x-tmx+xml",
};

const BYTE_ORDER_MARK = "\uFEFF";
const DOCUMENT_PART = "word/document.xml";
const KEY_COLUMN = "key";
const TARGET_COLUMN = "target_text";
const NO_BREAK_HYPHEN = "\u2011";
const SOFT_HYPHEN = "\u00AD";
/** An inline tag of a TMX segment, with the tag it stands for as its text. */
const TMX_TAG = /<ph\b[^>]*>([^<]*)<\/ph>/g;
/** An inline tag as spreadsheets and Word show it, such as `</a>`. */
const SHOWN_TAG = /<\/?[a-z][^<>]*>/g;

type Edit = (target: string) => string;

const escapeXml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const unescapeXml = (xml: string) =>
  xml
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");

/** A table's rows under its header, with the places of the key and the target in each row. */
function table(records: string[][]) {
  const [header, ...rows] = records;
  const keyColumn = header!.indexOf(KEY_COLUMN);
  const targetColumn = header!.indexOf(TARGET_COLUMN);
  expect([keyColumn, targetColumn]).not.toContain(-1);
  return { header: header!, rows, keyColumn, targetColumn };
}

/** The records with these targets edited. Every key must be in the file. */
function editRecords(records: string[][], edits: Record<string, Edit>) {
  const { header, rows, keyColumn, targetColumn } = table(records);
  expect(rows.map((row) => row[keyColumn])).toEqual(expect.arrayContaining(Object.keys(edits)));
  return [
    header,
    ...rows.map((row) =>
      row.map((cell, column) => {
        const edit = column === targetColumn ? edits[row[keyColumn]!] : undefined;
        return edit ? edit(cell) : cell;
      }),
    ),
  ];
}

const recordTargets = (records: string[][]) => {
  const { rows, keyColumn, targetColumn } = table(records);
  return Object.fromEntries(rows.map((row) => [row[keyColumn]!, row[targetColumn]!]));
};

function readCsv(file: Buffer) {
  // `raw` keeps a cell such as "=SUM(A1)" as the text it is.
  const book = XLSX.read(file.toString("utf8"), { type: "string", raw: true });
  return XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]!]!, {
    header: 1,
    defval: "",
    blankrows: false,
  });
}

/** A CSV file with quotes only around the cells that need them. */
const csvText = (records: string[][], separator: string, lineEnd: string) =>
  records
    .map((record) =>
      record
        .map((cell) =>
          cell.includes(separator) || /["\r\n]/.test(cell)
            ? `"${cell.replaceAll('"', '""')}"`
            : cell,
        )
        .join(separator)
        .concat(lineEnd),
    )
    .join("");

/**
 * The CSV as Excel saves it: a line ends in CR LF, only cells that need quotes have them, and
 * countries that write 1,5 for one and a half get semicolons.
 */
export function saveCsvInExcel(
  file: Buffer,
  { separator, byteOrderMark }: { separator: "," | ";"; byteOrderMark: boolean },
) {
  const csv = csvText(readCsv(file), separator, "\r\n");
  return Buffer.from(`${byteOrderMark ? BYTE_ORDER_MARK : ""}${csv}`, "utf8");
}

const rowsXml = (document: string) => document.match(/<w:tr>[\s\S]*?<\/w:tr>/g) ?? [];
const cellsXml = (row: string) => row.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? [];

/** The text of a cell the app wrote: one paragraph for each line. */
const cellText = (cell: string) =>
  (cell.match(/<w:p\/>|<w:p>[\s\S]*?<\/w:p>/g) ?? [])
    .map((paragraph) =>
      [...paragraph.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)]
        .map(([, text]) => unescapeXml(text!))
        .join(""),
    )
    .join("\n");

async function openWord(file: Buffer) {
  const zip = await JSZip.loadAsync(file);
  const document = await zip.file(DOCUMENT_PART)!.async("string");
  return { zip, document, records: rowsXml(document).map((row) => cellsXml(row).map(cellText)) };
}

/** Rewrites every cell of a Word file. `write` gets its text and where it is. */
async function rewriteWord(
  file: Buffer,
  write: (text: string, key: string, column: number) => string,
) {
  const { zip, document, records } = await openWord(file);
  const { keyColumn } = table(records);
  let row = 0;
  const edited = document.replace(/<w:tr>[\s\S]*?<\/w:tr>/g, (rowXml) => {
    const record = records[row]!;
    row += 1;
    let column = 0;
    return rowXml.replace(/<w:tc>[\s\S]*?<\/w:tc>/g, () => {
      const cell = write(record[column]!, record[keyColumn]!, column);
      column += 1;
      return `<w:tc><w:tcPr><w:tcW w:w="2057" w:type="dxa"/></w:tcPr>${cell}</w:tc>`;
    });
  });
  zip.file(DOCUMENT_PART, edited);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/** A run as Word writes it: special hyphens are elements, and outer spaces need `preserve`. */
function runXml(text: string, element: "t" | "delText" = "t") {
  const parts = text.split(new RegExp(`([${NO_BREAK_HYPHEN}${SOFT_HYPHEN}])`)).map((part) => {
    if (part === NO_BREAK_HYPHEN) return "<w:noBreakHyphen/>";
    if (part === SOFT_HYPHEN) return "<w:softHyphen/>";
    if (part === "") return "";
    const space = part === part.trim() ? "" : ' xml:space="preserve"';
    return `<w:${element}${space}>${escapeXml(part)}</w:${element}>`;
  });
  return `<w:r w:rsidRPr="00A41C2E"><w:rPr><w:lang w:val="fr-FR"/></w:rPr>${parts.join("")}</w:r>`;
}

/** A paragraph whose text is in two runs, as after someone typed in the middle of it. */
function paragraphXml(line: string) {
  const letters = [...line];
  const middle = Math.floor(letters.length / 2);
  return [
    '<w:p w:rsidR="00A41C2E" w:rsidRDefault="00A41C2E"><w:pPr>',
    '<w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs><w:rPr><w:lang w:val="fr-FR"/></w:rPr>',
    '</w:pPr><w:proofErr w:type="spellStart"/>',
    letters.length > 0 ? runXml(letters.slice(0, middle).join("")) : "",
    '<w:proofErr w:type="spellEnd"/>',
    letters.length > 0 ? runXml(letters.slice(middle).join("")) : "",
    "</w:p>",
  ].join("");
}

/** The file after someone opened it in Word, changed these targets by key, and saved it. */
export function saveInWord(file: Buffer, targets: Record<string, string>) {
  return editInWord(file, targets, (_before, after) =>
    after.split("\n").map(paragraphXml).join(""),
  );
}

/**
 * The file after someone changed these targets with Track Changes on: Word keeps the old text
 * beside the new. A line taken out keeps its paragraph, and the break before it is marked deleted.
 */
export function saveInWordWithTrackedChanges(file: Buffer, targets: Record<string, string>) {
  const by = 'w:author="Reviewer" w:date="2026-12-01T09:00:00Z"';
  return editInWord(file, targets, (before, after) => {
    const old = before.split("\n");
    const lines = after.split("\n");
    return Array.from({ length: Math.max(old.length, lines.length) }, (_, index) => {
      const mark =
        index >= lines.length - 1 && index < old.length - 1
          ? `<w:del w:id="${index + 1}" ${by}/>`
          : index >= old.length - 1 && index < lines.length - 1
            ? `<w:ins w:id="${index + 1}" ${by}/>`
            : "";
      const removed = old[index]
        ? `<w:del w:id="${index + 101}" ${by}>${runXml(old[index]!, "delText")}</w:del>`
        : "";
      const added = lines[index]
        ? `<w:ins w:id="${index + 201}" ${by}>${runXml(lines[index]!)}</w:ins>`
        : "";
      return `<w:p><w:pPr><w:rPr>${mark}</w:rPr></w:pPr>${removed}${added}</w:p>`;
    }).join("");
  });
}

async function editInWord(
  file: Buffer,
  targets: Record<string, string>,
  changedCell: (before: string, after: string) => string,
) {
  const { records } = await openWord(file);
  const { rows, keyColumn, targetColumn } = table(records);
  expect(rows.map((row) => row[keyColumn])).toEqual(expect.arrayContaining(Object.keys(targets)));
  return rewriteWord(file, (text, key, column) =>
    column === targetColumn && key in targets
      ? changedCell(text, targets[key]!)
      : text.split("\n").map(paragraphXml).join(""),
  );
}

/** The key of each TMX unit, and the inside of its second segment, the target. */
const TMX_UNIT =
  /(<tu\b[^>]*\btuid="([^"]*)"[^>]*>(?:(?!<\/tu>)[\s\S])*?<seg>[\s\S]*?<\/seg>(?:(?!<\/tu>)[\s\S])*?<seg>)([\s\S]*?)(<\/seg>)/g;

function editTmx(tmx: string, edits: Record<string, Edit>) {
  const left = new Set(Object.keys(edits));
  const edited = tmx.replace(
    TMX_UNIT,
    (unit, open: string, tuid: string, target: string, close: string) => {
      const key = unescapeXml(tuid);
      const edit = edits[key];
      left.delete(key);
      return edit ? `${open}${edit(target)}${close}` : unit;
    },
  );
  expect([...left], "strings missing from the TMX").toEqual([]);
  return edited;
}

/** The target of every string in the file, by key, as its program shows it. */
export async function readReviewTargets(
  format: ReviewFormat,
  file: Buffer,
): Promise<Record<string, string>> {
  if (format === "TMX") {
    return Object.fromEntries(
      [...file.toString("utf8").matchAll(TMX_UNIT)].map(([, , tuid, target]) => [
        unescapeXml(tuid!),
        unescapeXml(target!.replace(TMX_TAG, "$1")),
      ]),
    );
  }
  return recordTargets(format === "CSV" ? readCsv(file) : (await openWord(file)).records);
}

/** The file with new targets for these strings, by key, and every other text as it was. */
export async function changeReviewTargets(
  format: ReviewFormat,
  file: Buffer,
  targets: Record<string, string>,
) {
  if (format === "DOCX") return saveInWord(file, targets);
  const edits = Object.fromEntries(
    Object.entries(targets).map(([key, text]) => [
      key,
      () => (format === "TMX" ? escapeXml(text) : text),
    ]),
  );
  return editReviewTargets(format, file, edits);
}

/**
 * The file with these targets edited in place, for a change around their inline tags. An edit gets
 * the target as `format` writes it: a TMX one has its tags in `<ph>` elements.
 */
export async function editReviewTargets(
  format: ReviewFormat,
  file: Buffer,
  edits: Record<string, Edit>,
) {
  if (format === "TMX") {
    return Buffer.from(editTmx(file.toString("utf8"), edits), "utf8");
  }
  if (format === "DOCX") {
    const targets = await readReviewTargets(format, file);
    return saveInWord(
      file,
      Object.fromEntries(Object.entries(edits).map(([key, edit]) => [key, edit(targets[key]!)])),
    );
  }
  // As a plain text tool writes it: commas, and no byte order mark.
  return Buffer.from(csvText(editRecords(readCsv(file), edits), ",", "\n"), "utf8");
}

/** A target without its last inline tag, as when a reviewer deletes one by mistake. */
export function withoutLastTag(format: ReviewFormat, target: string) {
  const last = [...target.matchAll(format === "TMX" ? TMX_TAG : SHOWN_TAG)].at(-1);
  expect(last, `an inline tag in "${target}"`).toBeDefined();
  return `${target.slice(0, last!.index)}${target.slice(last!.index + last![0].length)}`;
}
