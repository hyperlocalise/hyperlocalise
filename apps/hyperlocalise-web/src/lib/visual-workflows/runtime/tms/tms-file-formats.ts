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

import type { VisualTmsProvider } from "../../schema/types";
import {
  inferSupportedTranslationFileFormat,
  type SupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";

export type TranslationFileFormat = SupportedTranslationFileFormat;

/** Smartling's `fileType` for each format it reads. */
export const SMARTLING_FILE_TYPES: Partial<Record<TranslationFileFormat, string>> = {
  json: "json",
  yaml: "yaml",
  arb: "arb",
  xliff: "xliff",
  po: "gettext",
  "qt-ts": "qt",
  html: "html",
  markdown: "markdown",
  mdx: "mdx",
  txt: "plain_text",
  strings: "ios",
  stringsdict: "stringsdict",
  xcstrings: "xcstrings",
  csv: "csv",
  xml: "android",
  resx: "resx",
  properties: "java_properties",
  php: "php_resource",
  ftl: "fluent",
};

/** Lokalise's `format` for each format it both reads and writes as one file per language. */
export const LOKALISE_FILE_FORMATS: Partial<Record<TranslationFileFormat, string>> = {
  json: "json",
  yaml: "yaml",
  arb: "arb",
  xliff: "xlf",
  po: "po",
  "qt-ts": "ts",
  strings: "strings",
  stringsdict: "stringsdict",
  xcstrings: "xcstrings",
  csv: "csv",
  ini: "ini",
  xml: "xml",
  resx: "resx",
  properties: "properties",
};

/** The format of a file the TMS can take, or null. Phrase works the format out by itself. */
export function tmsFileFormat(
  provider: VisualTmsProvider,
  path: string,
): TranslationFileFormat | null {
  const format = inferSupportedTranslationFileFormat(path);
  if (!format) return null;
  if (provider === "smartling") return SMARTLING_FILE_TYPES[format] ? format : null;
  if (provider === "lokalise") return LOKALISE_FILE_FORMATS[format] ? format : null;
  return format;
}
