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

import { db, type DatabaseClient } from "@/lib/database/client";

/** A project with fewer marks is cheap to read, so its repeated marks may stay. */
export const PROGRESS_MARKS_COMPACT_MIN = 1_000;
/** Projects one cron tick compacts at most; the next tick carries on. */
export const PROGRESS_MARKS_COMPACT_MAX_PROJECTS = 100;

/**
 * Deletes `translation_progress_marks` rows that repeat another one, and those of deleted projects.
 * go-svc deletes a project's marks when someone looks at its progress; this bounds them for
 * projects that change while nobody looks. See `drizzle/0372_translation_progress_counts.sql`.
 */
export async function compactTranslationProgressMarks(
  options: { database?: DatabaseClient; minMarks?: number } = {},
): Promise<{ deleted: number }> {
  const database = options.database ?? db;
  const minMarks = options.minMarks ?? PROGRESS_MARKS_COMPACT_MIN;
  const result = await database.execute<{ deleted: number }>(
    sql`SELECT compact_translation_progress_marks(${minMarks}::integer, ${PROGRESS_MARKS_COMPACT_MAX_PROJECTS}::integer) AS deleted`,
  );
  return { deleted: Number(result.rows[0]?.deleted ?? 0) };
}
