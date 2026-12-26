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
/** The characters a file name cannot have on some systems. */
// eslint-disable-next-line no-control-regex
const RESERVED_FILENAME_CHARACTERS = /[\x00-\x1f\x7f/\\:*?"<>|]/g;

/** `messages.json` in `fr-FR` is `messages-fr-FR.json`. */
export function withLocaleSuffix(filename: string, targetLocale: string): string {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot === -1) {
    return `${filename}-${targetLocale}`;
  }
  return `${filename.slice(0, lastDot)}-${targetLocale}${filename.slice(lastDot)}`;
}

/**
 * The name people see on the file a job made. Unlike the name in the sandbox, it keeps accents,
 * spaces and other scripts. `outputFilename` in the finish Lambda names its files the same way.
 */
export function jobOutputFilename(sourceFilename: string, targetLocale: string): string {
  return withLocaleSuffix(sourceFilename.replace(RESERVED_FILENAME_CHARACTERS, "_"), targetLocale);
}
