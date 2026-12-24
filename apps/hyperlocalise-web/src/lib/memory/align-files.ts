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
import type { GoSvcRecord } from "@/lib/go-svc/go-svc-client.types";

/** How much text of a document one pair holds. Files with keys ignore it. */
export type MemoryAlignSegmentation = "paragraph" | "sentence";

/** A source text with its translation, as go-svc pairs them. A side with no match is empty. */
export type MemoryAlignRow = {
  key?: string;
  source: string;
  target: string;
  /** The pair is likely wrong, or is not a translation. */
  check: boolean;
};

export type MemoryAlignResponse = GoSvcRecord & {
  sourceLocale: string;
  targetLocale: string;
  rows: MemoryAlignRow[];
};

/** go-svc refuses larger files (memoryAlignMaxFileBytes). */
export const MEMORY_ALIGN_MAX_MEGABYTES = 10;
export const MEMORY_ALIGN_MAX_BYTES = MEMORY_ALIGN_MAX_MEGABYTES * 1024 * 1024;

/** `accept` value of the file inputs. go-svc decides (kindByExtension in internal/i18n/filealign). */
export const MEMORY_ALIGN_ACCEPT = [
  "docx",
  "pptx",
  "pdf",
  "html",
  "htm",
  "md",
  "mdx",
  "markdown",
  "mdown",
  "mkdn",
  "mdwn",
  "mkd",
  "adoc",
  "asciidoc",
  "asc",
  "txt",
  "json",
  "jsonc",
  "yaml",
  "yml",
  "arb",
  "po",
  "strings",
  "stringsdict",
  "xcstrings",
  "csv",
  "tsv",
  "xlsx",
  "toml",
  "php",
  "ftl",
  "xml",
  "resx",
  "resw",
  "properties",
  "ini",
  "srt",
  "vtt",
  "sbv",
]
  .map((extension) => `.${extension}`)
  .join(",");

/** The memory importer takes this prefix off a cell that a spreadsheet would run as a formula. */
const FORMULA_ESCAPE_PREFIX = "__HYPERLOCALISE_CSV_FORMULA__";
const FORMULA_PATTERN = /^ *[=+\-@\t\r\n]/;

function csvCell(value: string) {
  const escaped =
    value.startsWith(FORMULA_ESCAPE_PREFIX) || FORMULA_PATTERN.test(value)
      ? `${FORMULA_ESCAPE_PREFIX}${value}`
      : value;
  return `"${escaped.replaceAll('"', '""')}"`;
}

/** Writes reviewed pairs as a CSV file that the memory importer reads. */
export function memoryAlignCsvFile(input: {
  rows: readonly Pick<MemoryAlignRow, "source" | "target">[];
  sourceLocale: string;
  targetLocale: string;
  filename: string;
}) {
  const lines = [
    ["source_locale", "target_locale", "source_text", "target_text"],
    ...input.rows.map((row) => [input.sourceLocale, input.targetLocale, row.source, row.target]),
  ].map((cells) => cells.map(csvCell).join(","));
  return new File([`${lines.join("\r\n")}\r\n`], input.filename, { type: "text/csv" });
}
