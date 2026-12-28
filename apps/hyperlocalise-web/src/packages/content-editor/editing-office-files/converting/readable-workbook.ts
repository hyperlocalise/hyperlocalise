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
/** Old Excel workbooks (.xls) start with this. Newer Office files are zip archives. */
const COMPOUND_FILE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/**
 * A workbook as .xlsx, which is all our viewers read. Decided by content and not by name: the
 * translated copy of an .xls file is an .xlsx file. Values, formulas and sheets are kept, styles
 * are not, the same as in the file people download.
 */
export async function readableWorkbook(content: Uint8Array): Promise<Uint8Array> {
  if (!COMPOUND_FILE_SIGNATURE.every((byte, index) => content[index] === byte)) {
    return content;
  }
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(content, { type: "array", cellFormula: true, cellStyles: false });
  return new Uint8Array(
    XLSX.write(workbook, { type: "array", bookType: "xlsx", compression: true }) as ArrayBuffer,
  );
}
