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

import { db } from "@/lib/database/client";

import { acceptedSpellcheckWordsByLocale, type SpellcheckWordRow } from "./accepted-words";

/** The words that a project's active dictionaries accept, by `normalizeSpellcheckLocale`. */
export async function loadAcceptedSpellcheckWords(
  input: { organizationId: string; projectId: string },
  targetLocales: readonly string[],
) {
  const { rows } = await db.execute<SpellcheckWordRow>(sql`
    select w.library_id as "dictionaryId", w.locale, w.word, w.match_case as "matchCase",
      w.locale = any(d.shared_locales) as "shared"
    from project_spellcheck_word_libraries p
    join spellcheck_word_libraries d on d.id = p.library_id and d.status = 'active'
    join spellcheck_word_library_words w on w.library_id = d.id
    where p.organization_id = ${input.organizationId} and p.project_id = ${input.projectId}
    order by p.priority, w.created_at, w.id`);
  return acceptedSpellcheckWordsByLocale(rows, targetLocales);
}
