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
