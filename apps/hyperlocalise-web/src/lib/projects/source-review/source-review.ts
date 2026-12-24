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
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";

import { db, schema, type DatabaseClient, type DatabaseTransaction } from "@/lib/database/client";

/**
 * Which strings wait for a person to approve their source text before they are translated.
 *
 * A project asks for it with `source_review_required`. A string then waits until its
 * `source_approved_at` is set, and a database trigger clears that when the source text changes.
 * While a string waits, translation jobs leave it alone and nobody saves a translation of it.
 * Imports of existing translations are let through. Keep the rule in step with go-svc's
 * `internal/sourcereview`.
 */
export const SOURCE_REVIEW_PENDING_CODE = "source_review_pending";
export const SOURCE_REVIEW_PENDING_MESSAGE =
  "The source text waits for review. It can be translated once it is approved.";

/** Strings read at a time, so a statement never takes a whole large project's ids. */
const KEY_BATCH_SIZE = 5_000;

/**
 * SQL for whether a row of `project_translation_keys` waits for its source text to be approved.
 * Hidden strings, blank ones, plural forms only target languages have, and the callout marks the
 * editor leaves out never do.
 */
export function awaitsSourceReviewSql(): SQL<boolean> {
  const keys = schema.projectTranslationKeys;
  return sql<boolean>`(${keys.sourceApprovedAt} is null and not ${keys.isHidden} and not ${keys.pluralTargetOnly}
    and btrim(${keys.sourceText}) not in ('', ':::') and btrim(${keys.sourceText}) not like ':::callout%'
    and exists (select 1 from projects srp where srp.id = ${keys.projectId} and srp.source_review_required))`;
}

/** The ids among `translationKeyIds` that wait for their source text to be approved. */
export async function listKeysAwaitingSourceReview(
  input: { projectId: string; translationKeyIds: readonly string[] },
  database: DatabaseClient | DatabaseTransaction = db,
): Promise<Set<string>> {
  const waiting = new Set<string>();
  const keys = schema.projectTranslationKeys;
  for (let start = 0; start < input.translationKeyIds.length; start += KEY_BATCH_SIZE) {
    const rows = await database
      .select({ id: keys.id })
      .from(keys)
      .where(
        and(
          eq(keys.projectId, input.projectId),
          inArray(keys.id, input.translationKeyIds.slice(start, start + KEY_BATCH_SIZE)),
          awaitsSourceReviewSql(),
        ),
      );
    for (const row of rows) waiting.add(row.id);
  }
  return waiting;
}

/** Whether one string waits for its source text to be approved. */
export async function isAwaitingSourceReview(input: {
  projectId: string;
  translationKeyId: string;
}): Promise<boolean> {
  const waiting = await listKeysAwaitingSourceReview({
    projectId: input.projectId,
    translationKeyIds: [input.translationKeyId],
  });
  return waiting.size > 0;
}
