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
import "server-only";

import { enqueueFileTranslationsImportedActivity } from "@/lib/activity-log/file-segment-events";
import type { TranslationImportStatus } from "@/lib/projects/files/translation-file-import-state-schema";
import {
  importApprovedProjectTranslationsFromEntries,
  type ImportProtections,
} from "@/lib/projects/translations/project-translation-service";

import {
  groupCatBilingualImportEntries,
  maxReportedImportKeys,
} from "./content-editor-bilingual-import";
import { type CatBilingualImportCounts } from "@/packages/content-editor/importing-and-exporting/bilingual-import";
import {
  maxCatFilteredExportSegments,
  type ContentEditorFilteredExportRow,
} from "./content-editor-filtered-export";

export async function importCatBilingualRows(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  rows: readonly ContentEditorFilteredExportRow[];
  actorUserId?: string | null;
  /** Native version branch; the default branch when omitted. */
  branchName?: string | null;
  /** What the import does with each row; changed rows go to review when omitted. */
  status?: TranslationImportStatus;
  /** What the import may change; a person's upload always sets this. */
  protections?: ImportProtections;
}): Promise<CatBilingualImportCounts> {
  if (input.rows.length > maxCatFilteredExportSegments) {
    throw new Error("too many rows");
  }

  const grouped = groupCatBilingualImportEntries({
    rows: input.rows,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
  });

  let matched = 0;
  let imported = 0;
  let unchanged = 0;
  let skipped = grouped.skipped;
  let tagMismatch = 0;
  const tagMismatchKeys: string[] = [];
  const qaMustFixKeys: string[] = [];
  const protectedCounts = {
    hidden: 0,
    locked: 0,
    equalToSource: 0,
    keptApproved: 0,
    qaMustFix: 0,
  };

  for (const [sourcePath, entries] of grouped.entriesByPath) {
    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath,
      targetLocale: input.targetLocale,
      entries,
      actorUserId: input.actorUserId ?? null,
      branchName: input.branchName,
      status: input.status ?? "needs_review",
      // A translation whose inline tags differ from the source would never reach the file.
      requireMatchingInlineTags: true,
      ignoreLineBreakStyle: true,
      ...(input.protections ? { protections: input.protections } : {}),
    });
    protectedCounts.hidden += result.hidden ?? 0;
    protectedCounts.locked += result.locked ?? 0;
    protectedCounts.equalToSource += result.equalToSource ?? 0;
    protectedCounts.keptApproved += result.keptApproved ?? 0;
    protectedCounts.qaMustFix += result.qaMustFix ?? 0;
    qaMustFixKeys.push(
      ...(result.qaMustFixKeys ?? []).slice(0, maxReportedImportKeys - qaMustFixKeys.length),
    );
    matched += result.matched;
    imported += result.imported;
    unchanged += result.unchanged;
    skipped += result.skipped;
    for (const key of result.tagMismatchKeys ?? []) {
      tagMismatch += 1;
      if (tagMismatchKeys.length < maxReportedImportKeys) {
        tagMismatchKeys.push(key);
      }
    }
    if (result.imported > 0) {
      await enqueueFileTranslationsImportedActivity({
        actorKind: input.actorUserId ? "user" : "system",
        actorUserId: input.actorUserId ?? null,
        actorCredentialId: null,
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath,
        targetLocale: input.targetLocale,
      });
    }
  }

  return {
    matched,
    imported,
    unchanged,
    skipped,
    files: grouped.entriesByPath.size,
    tagMismatch,
    tagMismatchKeys,
    ...(input.protections ? { ...protectedCounts, qaMustFixKeys } : {}),
  };
}
