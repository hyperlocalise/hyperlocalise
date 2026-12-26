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
/** What the importer said about the file, or about one unit of it. */
export type MemoryImportDiagnostic = {
  severity: string;
  code: string;
  message: string;
  unitIndex?: number | null;
  tuid?: string | null;
};

type ImportRecord = Record<string, unknown>;

export type MemoryImportFileLocale = {
  locale: string;
  sourceUnits: number;
  targetUnits: number;
  /** The regional locale the workspace uses for a bare language such as "fr". */
  suggestedLocale?: string;
};

export type MemoryImportSkippedUnits = {
  reason: string;
  locale?: string;
  units: number;
  rows?: number[];
};

export type MemoryImportSummary = {
  new: number;
  updated: number;
  unchanged: number;
  skipped: number;
  skippedReasons: MemoryImportSkippedUnits[];
};

export type MemoryImportSampleChange = {
  change: "new" | "updated" | "skipped";
  reason?: string;
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
  previousTargetText?: string;
};

export type MemoryImportReview = {
  locales: MemoryImportFileLocale[];
  summary: MemoryImportSummary;
  sampleChanges: MemoryImportSampleChange[];
  /** Whether the list of every change can be downloaded. */
  reportReady: boolean;
  /** The same for the list of skipped units, which exists once the import has run. */
  skippedReportReady: boolean;
};

/** Each language of the file, with the locale to save it in, or null to skip it. */
export type MemoryImportLocaleMapping = Record<string, string | null>;

/**
 * Reads what an import does, or did, from its counts. Null for imports that ran before the worker
 * recorded it: those have only the older counts.
 */
export function readMemoryImportReview(counts: ImportRecord | null): MemoryImportReview | null {
  if (!counts || !Array.isArray(counts.locales) || typeof counts.summary !== "object") return null;
  const summary = counts.summary as Partial<MemoryImportSummary> | null;
  if (!summary || typeof summary.new !== "number") return null;
  return {
    locales: counts.locales as MemoryImportFileLocale[],
    summary: {
      new: summary.new,
      updated: summary.updated ?? 0,
      unchanged: summary.unchanged ?? 0,
      skipped: summary.skipped ?? 0,
      skippedReasons: summary.skippedReasons ?? [],
    },
    sampleChanges: Array.isArray(counts.sampleChanges)
      ? (counts.sampleChanges as MemoryImportSampleChange[])
      : [],
    reportReady: counts.reportReady === true,
    skippedReportReady: counts.skippedReportReady === true,
  };
}

/** The mapping the last preview ran with, or null while nobody has chosen one. */
export function readMemoryImportLocaleMapping(
  options: ImportRecord,
): MemoryImportLocaleMapping | null {
  const mapping = options.localeMapping;
  return typeof mapping === "object" && mapping !== null
    ? (mapping as MemoryImportLocaleMapping)
    : null;
}

/** Where each language goes before the person changes anything. */
export function initialMemoryImportLocaleMapping(
  locales: MemoryImportFileLocale[],
  chosen: MemoryImportLocaleMapping | null,
): MemoryImportLocaleMapping {
  return Object.fromEntries(
    locales.map(({ locale, suggestedLocale }) => [
      locale,
      chosen ? (locale in chosen ? (chosen[locale] ?? null) : locale) : (suggestedLocale ?? locale),
    ]),
  );
}

/** Whether the mapping keeps at least one source and one target language. */
export function memoryImportMappingKeepsUnits(
  locales: MemoryImportFileLocale[],
  mapping: MemoryImportLocaleMapping,
): boolean {
  const kept = locales.filter(({ locale }) => mapping[locale] !== null);
  return kept.some((locale) => locale.sourceUnits > 0) && kept.some((l) => l.targetUnits > 0);
}

/** How a finished import ended for the person who ran it. */
export type MemoryImportOutcome =
  | "cancelled"
  /** The file could not be read, so nothing was saved. */
  | "failed"
  /** Every unit was skipped. */
  | "nothing"
  /** The memory already held every translation of the file. */
  | "unchanged"
  | "partial"
  | "complete";

/**
 * The outcome of a finished import, or null while it runs and for imports that recorded no summary.
 * Units of a language the person chose to skip do not make an import partial.
 */
export function memoryImportOutcome(attempt: {
  operation: string;
  status: string;
  failureCode: string | null;
  counts: ImportRecord | null;
}): MemoryImportOutcome | null {
  if (attempt.operation !== "import") return null;
  if (attempt.status === "failed") {
    return attempt.failureCode === "memory_import_cancelled" ? "cancelled" : "failed";
  }
  if (attempt.status !== "completed" && attempt.status !== "partially_successful") return null;
  const summary = readMemoryImportReview(attempt.counts)?.summary;
  if (!summary) return null;
  if (summary.new + summary.updated === 0) {
    return summary.unchanged > 0 && summary.skipped === 0 ? "unchanged" : "nothing";
  }
  return summary.skippedReasons.some(({ reason }) => reason !== "locale_skipped")
    ? "partial"
    : "complete";
}

/** The entries an import wrote, by the review status they got. */
export function readMemoryImportSaved(counts: ImportRecord | null): Record<string, number> {
  const saved = counts?.saved;
  return typeof saved === "object" && saved !== null ? (saved as Record<string, number>) : {};
}

/** One problem of an import, with the rows it kept out of the memory. */
export type MemoryImportIssue = {
  code: string;
  /** The skipped language, for `locale_skipped`. */
  locale?: string;
  units: number;
  /** The first rows with the problem, or units of a TMX or XLIFF file. */
  rows: number[];
  /** What the importer said about them. */
  details: string[];
};

const MAX_ISSUE_DETAILS = 3;

/** The diagnostic the importer writes for a skip reason, where the two have different names. */
const DIAGNOSTIC_CODES: Partial<Record<string, string>> = {
  source_exists: "source_exists_with_different_translation",
};

/**
 * Groups what an import left out by problem. A file that could not be read has no summary: then
 * the diagnostics say what is wrong.
 */
export function groupMemoryImportIssues(
  summary: MemoryImportSummary | null,
  diagnostics: MemoryImportDiagnostic[],
): MemoryImportIssue[] {
  const matching = (code: string) => diagnostics.filter((diagnostic) => diagnostic.code === code);
  const rowsOf = (found: MemoryImportDiagnostic[]) => [
    ...new Set(
      found.flatMap(({ unitIndex }) => (typeof unitIndex === "number" ? [unitIndex] : [])),
    ),
  ];
  const detailsOf = (found: MemoryImportDiagnostic[]) =>
    [...new Set(found.map(({ message }) => message))].slice(0, MAX_ISSUE_DETAILS);

  if (summary) {
    return summary.skippedReasons.map(({ reason, locale, units, rows }) => {
      const found = matching(DIAGNOSTIC_CODES[reason] ?? reason);
      return {
        code: reason,
        ...(locale ? { locale } : {}),
        units,
        rows: rows ?? rowsOf(found),
        details: detailsOf(found),
      };
    });
  }
  return [...new Set(diagnostics.map(({ code }) => code))].map((code) => {
    const found = matching(code);
    return { code, units: found.length, rows: rowsOf(found), details: detailsOf(found) };
  });
}

/** Diagnostics that are not about a skipped unit, such as a column the memory does not store. */
export function otherMemoryImportDiagnostics(
  issues: MemoryImportIssue[],
  diagnostics: MemoryImportDiagnostic[],
): MemoryImportDiagnostic[] {
  const grouped = new Set(issues.map(({ code }) => DIAGNOSTIC_CODES[code] ?? code));
  return diagnostics.filter(({ code }) => !grouped.has(code));
}
