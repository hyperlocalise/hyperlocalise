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
import { and, eq, inArray } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { BilingualDocumentSegment } from "@/lib/go-svc/go-svc-client.types";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import {
  maxCatSegmentLockBatch,
  setCatSegmentLocks,
} from "@/lib/projects/content-editor/content-editor-segment-lock-service";
import {
  MAX_SKIPPED_IMPORT_KEYS,
  type SkippedImportKeys,
  translationImportSkipReasons,
} from "@/lib/projects/files/translation-file-import-state-schema";
import {
  importApprovedProjectTranslationsFromEntries,
  type ImportedTranslationCounts,
  type ImportedTranslationStatus,
  type ImportProtections,
} from "@/lib/projects/translations/project-translation-service";

/**
 * Imports the translations a Trados or memoQ file holds into its language, with their state:
 * - only a segment confirmed in the file can be approved here; drafts go to review.
 * - a confirmed translation that equals the source, such as a product name, is imported.
 * - a segment locked in the file is locked here too, for this language, after its translation is
 *   saved.
 */
export async function importBilingualDocumentTranslations(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  segments: readonly BilingualDocumentSegment[];
  actorUserId: string | null;
  branchName?: string | null;
  status: ImportedTranslationStatus;
  protections?: ImportProtections;
}): Promise<ImportedTranslationCounts> {
  const { segments, ...target } = input;
  const entriesOf = (confirmed: boolean) =>
    Object.fromEntries(
      segments
        .filter((segment) => segment.target && segment.confirmed === confirmed)
        .map((segment) => [segment.key, segment.target]),
    );
  const confirmed = await importApprovedProjectTranslationsFromEntries({
    ...target,
    entries: entriesOf(true),
    ...(input.protections
      ? { protections: { ...input.protections, allowEqualToSource: true } }
      : {}),
  });
  const drafts = await importApprovedProjectTranslationsFromEntries({
    ...target,
    entries: entriesOf(false),
    status: "needs_review",
  });
  await lockSegments(
    input,
    segments.filter((segment) => segment.locked).map((segment) => segment.key),
  );
  return addCounts(confirmed, drafts);
}

async function lockSegments(
  input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    actorUserId: string | null;
    branchName?: string | null;
  },
  keys: string[],
) {
  for (let start = 0; start < keys.length; start += maxCatSegmentLockBatch) {
    const rows = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .innerJoin(
        schema.repositorySourceFiles,
        eq(schema.repositorySourceFiles.id, schema.projectTranslationKeys.repositorySourceFileId),
      )
      .where(
        and(
          eq(schema.projectTranslationKeys.organizationId, input.organizationId),
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
          eq(schema.repositorySourceFiles.branchName, resolvedProjectBranchName(input.branchName)),
          inArray(
            schema.projectTranslationKeys.key,
            keys.slice(start, start + maxCatSegmentLockBatch),
          ),
        ),
      );
    await setCatSegmentLocks({
      organizationId: input.organizationId,
      projectId: input.projectId,
      targetLocale: input.targetLocale,
      externalStringIds: rows.map((row) => row.id),
      isLocked: true,
      actorUserId: input.actorUserId,
    });
  }
}

function addCounts(
  left: ImportedTranslationCounts,
  right: ImportedTranslationCounts,
): ImportedTranslationCounts {
  const sum = (a: number | undefined, b: number | undefined) => (a ?? 0) + (b ?? 0);
  return {
    matched: left.matched + right.matched,
    imported: left.imported + right.imported,
    unchanged: left.unchanged + right.unchanged,
    skipped: left.skipped + right.skipped,
    empty: left.empty + right.empty,
    unmatched: left.unmatched + right.unmatched,
    hidden: sum(left.hidden, right.hidden),
    locked: sum(left.locked, right.locked),
    equalToSource: sum(left.equalToSource, right.equalToSource),
    keptApproved: sum(left.keptApproved, right.keptApproved),
    qaMustFix: sum(left.qaMustFix, right.qaMustFix),
    skippedKeys: mergeSkippedKeys(left.skippedKeys, right.skippedKeys),
  };
}

function mergeSkippedKeys(left: SkippedImportKeys = {}, right: SkippedImportKeys = {}) {
  const merged: SkippedImportKeys = {};
  for (const reason of translationImportSkipReasons) {
    const keys = [...(left[reason] ?? []), ...(right[reason] ?? [])];
    if (keys.length > 0) merged[reason] = keys.slice(0, MAX_SKIPPED_IMPORT_KEYS);
  }
  return merged;
}
