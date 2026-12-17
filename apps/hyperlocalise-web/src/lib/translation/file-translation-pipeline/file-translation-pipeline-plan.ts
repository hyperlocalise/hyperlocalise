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
 * Key-value formats whose strings stand alone: the Go pipeline translates them string by
 * string and writes the file from the answers. Keep in step with the prepare Lambda's list. Documents, Office files, PDFs and media keep the
 * sandbox path, where the CLI segments and reassembles them.
 */
const PIPELINE_FILE_FORMATS = new Set([
  "json",
  "jsonc",
  "yaml",
  "arb",
  "xliff",
  "po",
  "qt-ts",
  "strings",
  "stringsdict",
  "xcstrings",
  "csv",
  "tsv",
  "toml",
  "ini",
  "xml",
  "resx",
  "resw",
  "properties",
  "php",
  "ftl",
  "javascript",
]);

export function isFileTranslationPipelineFormat(fileFormat: string): boolean {
  return PIPELINE_FILE_FORMATS.has(fileFormat);
}
