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
const FORMULA_START = /^\s*[=+\-@]|^[\t\r\n]/;

/** Keeps a spreadsheet from running a text, such as a name, as a formula. */
export const csvText = (value: string) => (FORMULA_START.test(value) ? `'${value}` : value);

function serializeCsvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

export function serializeCsvRows(rows: string[][]) {
  return rows.map((row) => row.map(serializeCsvCell).join(",")).join("\n");
}
