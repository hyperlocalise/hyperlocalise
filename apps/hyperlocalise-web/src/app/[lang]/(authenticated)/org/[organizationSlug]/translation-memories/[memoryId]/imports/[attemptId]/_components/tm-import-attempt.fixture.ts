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
import type { MemoryInterchangeAttempt } from "@/lib/go-svc/go-svc-client.types";

/** The same import once it ran: French was saved, some rows were not. */
export function finishedImportAttempt(
  changes: Partial<MemoryInterchangeAttempt> = {},
): MemoryInterchangeAttempt {
  const previewed = previewedImportAttempt();
  return {
    ...previewed,
    status: "completed",
    mode: "apply",
    format: "csv",
    sourceFilename: "marketing-site.csv",
    options: { localeMapping: { en: "en-US", "fr-FR": "fr-FR", ja: null } },
    counts: {
      ...previewed.counts,
      saved: { pending: 2300, approved: 40 },
      skippedReportReady: true,
      summary: {
        new: 2210,
        updated: 130,
        unchanged: 4,
        skipped: 26,
        skippedReasons: [
          { reason: "locale_skipped", locale: "ja", units: 9 },
          { reason: "missing_text", units: 3, rows: [12, 48, 310] },
          {
            reason: "source_exists",
            units: 14,
            rows: [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114],
          },
        ],
      },
    },
    ...changes,
  };
}

/** The same import when the memory already had another translation of every source. */
export function emptyImportAttempt(): MemoryInterchangeAttempt {
  const finished = finishedImportAttempt();
  return finishedImportAttempt({
    counts: {
      ...finished.counts,
      saved: {},
      sampleChanges: [],
      samples: [],
      summary: {
        new: 0,
        updated: 0,
        unchanged: 0,
        skipped: 2,
        skippedReasons: [{ reason: "source_exists", units: 2, rows: [2, 3] }],
      },
    },
  });
}

/** An import of a file that could not be read. */
export function failedImportAttempt(
  changes: Partial<MemoryInterchangeAttempt> = {},
): MemoryInterchangeAttempt {
  return previewedImportAttempt({
    status: "failed",
    format: "csv",
    sourceFilename: "marketing-site.csv",
    failureCode: "memory_interchange_failed",
    counts: {},
    ...changes,
  });
}

/** An import whose first preview found three languages and nobody has mapped them yet. */
export function previewedImportAttempt(
  changes: Partial<MemoryInterchangeAttempt> = {},
): MemoryInterchangeAttempt {
  return {
    id: "attempt-1",
    organizationId: "org-1",
    memoryId: "memory-1",
    createdByUserId: "user-1",
    actorDisplayName: "Ada Okafor",
    operation: "import",
    status: "preview_completed",
    importBatchId: "attempt-1",
    mode: "preview",
    format: "tmx",
    options: {},
    sourceFilename: "marketing-site.tmx",
    sourceByteSize: 482_000,
    sourceSha256: "abc",
    counts: {
      totalRead: 2356,
      created: 2210,
      updated: 130,
      variantCreated: 0,
      skipped: 0,
      warned: 0,
      failed: 0,
      reportReady: true,
      locales: [
        { locale: "en", sourceUnits: 1204, targetUnits: 0, suggestedLocale: "en-US" },
        { locale: "fr-FR", sourceUnits: 0, targetUnits: 1180 },
        { locale: "ja", sourceUnits: 0, targetUnits: 1176, suggestedLocale: "ja-JP" },
      ],
      summary: {
        new: 2210,
        updated: 130,
        unchanged: 4,
        skipped: 12,
        skippedReasons: [
          { reason: "locale_skipped", locale: "ja", units: 9 },
          { reason: "missing_text", units: 3 },
        ],
      },
      sampleChanges: [
        {
          change: "new",
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          sourceText: "Start your free trial",
          targetText: "Commencez votre essai gratuit",
        },
        {
          change: "updated",
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          sourceText: "Save changes",
          targetText: "Enregistrer les modifications",
          previousTargetText: "Sauvegarder",
        },
        {
          change: "skipped",
          reason: "locale_skipped",
          sourceLocale: "en-US",
          targetLocale: "ja",
          sourceText: "Log out",
          targetText: "ログアウト",
        },
      ],
    },
    headerSrclang: "en",
    diagnosticsTruncated: false,
    diagnosticsAvailability: "available",
    diagnosticsExpiresAt: null,
    retentionPolicy: "indefinite",
    failureCode: null,
    resultFilename: null,
    resultReady: false,
    createdAt: "2026-10-06T00:00:00.000000Z",
    completedAt: "2026-10-06T00:01:00.000000Z",
    ...changes,
  } as MemoryInterchangeAttempt;
}
