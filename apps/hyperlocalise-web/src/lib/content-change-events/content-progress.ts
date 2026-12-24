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
import { sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

import type { ContentProgressEventType } from "./content-change-events-contract";

/**
 * A character that is not white space. Translated means visible text, as go-svc's locale
 * progress counts it (`nonSpaceCharPattern` in apps/go-svc/project-locale-progress.go).
 */
const NON_SPACE_CHAR_PATTERN = String.raw`[^\s\u0085   -     　]`;

/** One file, or a whole project branch when `fileId` is null, in one locale. */
export type ContentProgressScope = {
  organizationId: string;
  projectId: string;
  branchName: string;
  fileId: string | null;
  locale: string;
};

export type ContentProgressCounts = { total: number; translated: number; approved: number };

export function contentProgressScopeKey(scope: ContentProgressScope): string {
  return [scope.projectId, scope.branchName, scope.fileId ?? "", scope.locale].join("\u001f");
}

/** The strings `k` that count towards the scope's progress. */
function countsInScope(scope: ContentProgressScope) {
  return sql`k.organization_id = ${scope.organizationId}
      AND k.project_id = ${scope.projectId}
      AND k.branch_name = ${scope.branchName}
      AND (${scope.fileId}::uuid IS NULL OR k.repository_source_file_id = ${scope.fileId}::uuid)
      AND k.is_hidden = false
      AND trim(k.source_text) <> ':::' AND trim(k.source_text) NOT LIKE ':::callout%'
      AND (NOT k.plural_target_only OR plural_category_used(k.plural_category, ${scope.locale}))`;
}

/**
 * Counts the strings of the scope as go-svc's locale progress does: visible strings only (not
 * hidden, not markdown callout fences, plural forms the locale uses), translated when the text is
 * visible and not rejected, approved when approved.
 */
export async function countContentProgress(
  scope: ContentProgressScope,
  database: Pick<typeof db, "execute"> = db,
): Promise<ContentProgressCounts> {
  const result = await database.execute<{
    total: number;
    translated: number;
    approved: number;
  }>(sql`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE t.status <> 'rejected' AND t.text ~ ${NON_SPACE_CHAR_PATTERN})::int AS translated,
      count(*) FILTER (WHERE t.status = 'approved')::int AS approved
    FROM project_translation_keys k
    LEFT JOIN project_translations t
      ON t.translation_key_id = k.id AND t.target_locale = ${scope.locale}
    WHERE ${countsInScope(scope)}`);
  const row = result.rows[0];
  return {
    total: Number(row?.total ?? 0),
    translated: Number(row?.translated ?? 0),
    approved: Number(row?.approved ?? 0),
  };
}

/**
 * Which progress events a scope reached: complete now and not complete when last seen. A scope
 * with no strings is never complete. A scope seen for the first time that is already complete
 * counts as reached, so a receiver hears of it at least once.
 */
export function reachedContentProgress(input: {
  fileScope: boolean;
  counts: ContentProgressCounts;
  wasTranslated: boolean;
  wasApproved: boolean;
}): { translated: boolean; approved: boolean; events: ContentProgressEventType[] } {
  const translated = input.counts.total > 0 && input.counts.translated >= input.counts.total;
  const approved = input.counts.total > 0 && input.counts.approved >= input.counts.total;
  const events: ContentProgressEventType[] = [];
  if (translated && !input.wasTranslated) {
    events.push(input.fileScope ? "file.translated" : "project.translated");
  }
  if (approved && !input.wasApproved) {
    events.push(input.fileScope ? "file.approved" : "project.approved");
  }
  return { translated, approved, events };
}

/**
 * Whether the scope fell below 100% since it was last counted. A string added and translated
 * between two counts is complete at both, so only the logged changes show that it fell. Changes of
 * strings that do not count now, such as hidden ones, are left out.
 */
async function findProgressDrops(
  scope: ContentProgressScope,
  stateId: string,
  database: Pick<typeof db, "execute">,
): Promise<{ translated: boolean; approved: boolean }> {
  const result = await database.execute<{ translated: boolean; approved: boolean }>(sql`
    SELECT
      -- A new string and one whose translation was deleted had no translation.
      coalesce(bool_or(e.type IN ('string.added', 'translation.deleted')), false) AS translated,
      -- A translation that became approved was not approved before.
      count(*) > 0 AS approved
    FROM content_progress_states s
    JOIN content_change_events e
      ON e.organization_id = s.organization_id
      AND e.occurred_at > s.updated_at
      AND e.project_id = s.project_id
      AND coalesce(e.branch_name, 'main') = s.branch_name
      AND e.type IN ('string.added', 'translation.deleted', 'translation.approved')
      AND (e.target_locale IS NULL OR e.target_locale = s.target_locale)
    WHERE s.id = ${stateId}
      AND EXISTS (
        SELECT 1 FROM project_translation_keys k
        WHERE k.id = ANY(CASE WHEN e.type = 'string.added' THEN e.entity_ids ELSE e.translation_key_ids END)
          AND ${countsInScope(scope)}
      )`);
  const row = result.rows[0];
  return { translated: row?.translated ?? false, approved: row?.approved ?? false };
}

/**
 * Counts the scope again and, in one transaction holding its state row, records whether it is
 * complete and writes a progress event for each 100% it newly reached. Returns those events.
 */
export async function checkContentProgress(
  scope: ContentProgressScope,
  now: Date = new Date(),
): Promise<ContentProgressEventType[]> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`
      INSERT INTO content_progress_states
        (organization_id, project_id, branch_name, repository_source_file_id, target_locale)
      VALUES (${scope.organizationId}, ${scope.projectId}, ${scope.branchName},
        ${scope.fileId}::uuid, ${scope.locale})
      ON CONFLICT (project_id, branch_name,
        coalesce(repository_source_file_id, '00000000-0000-0000-0000-000000000000'::uuid),
        target_locale)
      DO NOTHING`);
    const state = await tx.execute<{
      id: string;
      translated_at: Date | null;
      approved_at: Date | null;
    }>(sql`
      SELECT id, translated_at, approved_at
      FROM content_progress_states
      WHERE project_id = ${scope.projectId}
        AND branch_name = ${scope.branchName}
        AND coalesce(repository_source_file_id, '00000000-0000-0000-0000-000000000000'::uuid)
          = coalesce(${scope.fileId}::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
        AND target_locale = ${scope.locale}
      FOR UPDATE`);
    const row = state.rows[0];
    if (!row) {
      return [];
    }

    const counts = await countContentProgress(scope, tx);
    const dropped = await findProgressDrops(scope, row.id, tx);
    const reached = reachedContentProgress({
      fileScope: scope.fileId !== null,
      counts,
      wasTranslated: row.translated_at !== null && !dropped.translated,
      wasApproved: row.approved_at !== null && !dropped.approved,
    });

    // `updated_at` is the database's clock, as `occurred_at` is: the next count compares the two.
    await tx.execute(sql`
      UPDATE content_progress_states SET
        translated_at = CASE WHEN ${reached.translated}::boolean THEN coalesce(CASE WHEN ${!dropped.translated}::boolean THEN translated_at END, ${now}::timestamptz) END,
        approved_at = CASE WHEN ${reached.approved}::boolean THEN coalesce(CASE WHEN ${!dropped.approved}::boolean THEN approved_at END, ${now}::timestamptz) END,
        updated_at = clock_timestamp()
      WHERE id = ${row.id}`);

    if (reached.events.length > 0) {
      await tx.insert(schema.contentChangeEvents).values(
        reached.events.map((type) => ({
          organizationId: scope.organizationId,
          projectId: scope.projectId,
          type,
          branchName: scope.branchName,
          repositorySourceFileId: scope.fileId,
          targetLocale: scope.locale,
        })),
      );
    }
    return reached.events;
  });
}
