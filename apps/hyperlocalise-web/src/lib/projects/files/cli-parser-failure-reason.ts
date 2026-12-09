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

const PARSER_ERROR_PREFIX = "translation file parser:";
const PARSE_PATH_PREFIX = /^parse "[^"]*":\s*/;
const MAX_REASON_LENGTH = 300;

/** Marker the ingest workflow looks for to show the parser's own message. */
export const PARSER_ERROR_MARKER = "parser error: ";

/**
 * Pulls the parser's own message out of `hl entries` output, without the
 * sandbox file path, so the Files page can say why extraction failed.
 * Returns null when the output has no parser error.
 */
export function cliParserFailureReason(output: string | null | undefined): string | null {
  if (!output) {
    return null;
  }
  for (const line of output.split("\n")) {
    const start = line.indexOf(PARSER_ERROR_PREFIX);
    if (start === -1) {
      continue;
    }
    const reason = line
      .slice(start + PARSER_ERROR_PREFIX.length)
      .trim()
      .replace(PARSE_PATH_PREFIX, "")
      .trim();
    if (!reason) {
      continue;
    }
    return reason.length > MAX_REASON_LENGTH
      ? `${reason.slice(0, MAX_REASON_LENGTH - 1)}…`
      : reason;
  }
  return null;
}
