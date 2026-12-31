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
/** What an import does with terms the glossary already has. */
export const GLOSSARY_IMPORT_MODES = ["create", "update", "merge", "replace"] as const;
export type GlossaryImportMode = (typeof GLOSSARY_IMPORT_MODES)[number];

export type GlossaryFileFormat = "csv" | "tbx" | "xlsx";

/** What a column of a file with one column per language holds. */
export type GlossaryImportColumnTarget =
  | { kind: "locale" | "field"; value: string }
  | { kind: "ignore"; value?: undefined };

/** What was read from a file before its import. */
export type GlossaryImportInspection = {
  /** `long` has one row per term, `wide` one row per concept and one column per language. */
  layout: "long" | "wide" | "tbx";
  columns: readonly {
    header: string;
    sample: readonly string[];
    suggestion: GlossaryImportColumnTarget | null;
  }[];
  /** The languages found in the file. */
  locales: readonly string[];
  sourceLocale: string;
  /** The languages to offer for a column, the likely ones first. */
  availableLocales: readonly string[];
};

/** The glossaries of a connected TMS. */
export type TmsGlossaries = {
  /** The TMS, or null while none is connected. */
  provider: string | null;
  glossaries: readonly { externalId: string; name: string; termCount?: number }[];
};

export type GlossaryImportPreviewRow = {
  primaryTerm: string;
  kind: "new" | "updated" | "removed";
  changes: readonly {
    /** Null for a field of the concept itself. */
    locale: string | null;
    field: string;
    before: string | null;
    after: string | null;
  }[];
};

export type GlossaryImportSkippedRow = {
  sourceRow: number | null;
  term: string;
  code: string;
  message: string;
};

export type GlossaryImportPreview = {
  rows: readonly GlossaryImportPreviewRow[];
  skipped: readonly GlossaryImportSkippedRow[];
  /** Pictures the import leaves out. An older preview doesn't say. */
  pictures?: readonly GlossaryImportSkippedRow[];
  /** The import has more changes or skipped rows than are listed. */
  truncated: boolean;
  /** Replace all refuses this file because some of its rows have errors. */
  replaceBlocked: boolean;
};

/** One import, preview of an import, or export. */
export type GlossaryRun = {
  id: string;
  operation: "import" | "export";
  status: string;
  format: GlossaryFileFormat;
  mode: string;
  sourceFilename: string | null;
  resultFilename?: string | null;
  resultReady?: boolean;
  /** How many concepts there are of each kind, such as "new". */
  counts: Readonly<Record<string, unknown>>;
  errorMessage?: string | null;
  createdAt: string;
  backupReady?: boolean;
  /** The import that a preview became. */
  committedRunId?: string | null;
  /** What the import would change, once a preview is ready. */
  preview?: GlossaryImportPreview;
};

/** A problem or a note about one row of a file. */
export type GlossaryRunEntry = { id: string; severity: string; code: string; message: string };
