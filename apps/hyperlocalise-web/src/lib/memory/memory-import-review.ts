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

export type MemoryImportFileLocale = {
  locale: string;
  sourceUnits: number;
  targetUnits: number;
  /** The regional locale the workspace uses for a bare language such as "fr". */
  suggestedLocale?: string;
};

export type MemoryImportSkippedUnits = { reason: string; locale?: string; units: number };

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
};

/** Each language of the file, with the locale to save it in, or null to skip it. */
export type MemoryImportLocaleMapping = Record<string, string | null>;

/**
 * Reads what an import does, or did, from its counts. Null for imports that ran before the worker
 * recorded it: those have only the older counts.
 */
export function readMemoryImportReview(counts: GoSvcRecord | null): MemoryImportReview | null {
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
  };
}

/** The mapping the last preview ran with, or null while nobody has chosen one. */
export function readMemoryImportLocaleMapping(
  options: GoSvcRecord,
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
