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
import { canonicalizeLocale } from "@/lib/i18n/locales";

/**
 * True once a project holds strings, translations or source files. The source
 * locale is locked from then on: changing it would silently relabel existing
 * source text, translations, TM pairs and MT/QA source language. Mirrors
 * `projectHasContentSQL` in go-svc.
 */
export async function projectHasContent(
  projectId: string,
  client: DatabaseClient = db,
): Promise<boolean> {
  const result = await client.execute<{ has_content: boolean }>(sql`
    select (
      exists(select 1 from project_translation_keys k where k.project_id = ${projectId})
      or exists(select 1 from project_translations t where t.project_id = ${projectId})
      or exists(select 1 from repository_source_files rsf where rsf.project_id = ${projectId})
      or exists(
        select 1 from stored_files sf where sf.project_id = ${projectId} and sf.role = 'source'
      )
    ) as has_content
  `);
  return result.rows[0]?.has_content === true;
}

/**
 * Whether two source locales name the same language, as go-svc's `sameCanonicalLocale` decides:
 * a legacy `en_US` and a resent `en-US` are the same, so saving the unchanged locale is not refused.
 */
export function sameLocale(a: string | null | undefined, b: string | null | undefined): boolean {
  const key = (value: string | null | undefined) => {
    const trimmed = (value ?? "").trim().replaceAll("_", "-");
    return (canonicalizeLocale(trimmed) ?? trimmed).toLowerCase();
  };
  return key(a) === key(b);
}
