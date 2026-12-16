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

const EXCEL_TARGET_COLUMN_MISSING_PATTERN =
  /has no column for "([^"]+)": map one in the import settings/g;

/** Target locales the CLI could not write a workbook for: no header row and no mapped column. */
export function excelTargetColumnMissingLocales(output: string): string[] {
  const locales = new Set<string>();
  for (const match of output.matchAll(EXCEL_TARGET_COLUMN_MISSING_PATTERN)) {
    locales.add(match[1]!);
  }
  return [...locales];
}

const CLI_ERROR_LINE_PATTERN = /error|failed|xlsx:|refus/i;
const CLI_ERROR_TAIL_LINES = 5;
const CLI_ERROR_LINE_MAX_LENGTH = 200;

/**
 * The last error lines of CLI output, for logs. Quoted text (sheet names, keys, strings) is
 * redacted, so no file content is logged.
 */
export function redactedCliErrorTail(output: string): string[] {
  return output
    .split("\n")
    .filter((line) => CLI_ERROR_LINE_PATTERN.test(line))
    .slice(-CLI_ERROR_TAIL_LINES)
    .map((line) =>
      line
        .replace(/"(?:[^"\\]|\\.)*"/g, '"…"')
        .replace(/'(?:[^'\\]|\\.)*'/g, "'…'")
        .trim()
        .slice(0, CLI_ERROR_LINE_MAX_LENGTH),
    );
}
