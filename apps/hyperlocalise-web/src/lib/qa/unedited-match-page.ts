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
import { and, eq, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";
import { memoryMatchScore } from "@/lib/reporting/memory-match-index";
import { penalizedMemoryMatchScore } from "@/lib/translation/memory-match-score";
import { canBeUneditedMatch, hasOtherSource, uneditedMatchMessage } from "@/lib/qa/unedited-match";

/** Entries with the same translation read per string: its own source first, then the closest. */
const MAX_ENTRIES_PER_STRING = 20;

export type UneditedMatchSegment = {
  sourceText: string;
  targetText: string;
  targetLocale: string;
  origin: TranslationOrigin | null;
  pluralCategory: string | null;
};

type SameTranslationEntry = {
  position: number;
  memory_id: string;
  source_text: string;
  from_project: boolean;
  created: number;
};

/**
 * The message of each segment whose translation is still that of a close memory match, or null. It
 * finds what `findUneditedMatch` finds in the editor, and also reads approved translations: these
 * are in the memory themselves, which must not hide the match that they were taken from.
 */
export async function findUneditedMatchesInPage(input: {
  projectId: string;
  sourceLocale: string;
  segments: readonly UneditedMatchSegment[];
}): Promise<(string | null)[]> {
  const messages = input.segments.map((): string | null => null);
  const checked = input.segments.flatMap((segment, position) =>
    canBeUneditedMatch({
      text: segment.targetText,
      isMachineText: segment.origin === "machine",
      isPluralForm: Boolean(segment.pluralCategory),
    })
      ? [{ ...segment, position }]
      : [],
  );
  if (checked.length === 0) return messages;

  const memories = await db
    .select({
      id: schema.memories.id,
      matchPenalty: schema.projectMemories.matchPenalty,
      suggestionMinScore: schema.memories.suggestionMinScore,
    })
    .from(schema.projectMemories)
    .innerJoin(schema.memories, eq(schema.projectMemories.memoryId, schema.memories.id))
    .where(
      and(
        eq(schema.projectMemories.projectId, input.projectId),
        eq(schema.memories.status, "active"),
        sql`${schema.memories.capabilityMode} is distinct from 'reference_only'`,
      ),
    );
  if (memories.length === 0) return messages;
  const memoryById = new Map(memories.map((memory) => [memory.id, memory]));

  // The hash is what the index holds: a translation can be too long for one.
  const { rows } = await db.execute<SameTranslationEntry>(sql`
    select wanted.position, entry.*
    from unnest(
      ${sql.param(checked.map((segment) => segment.position))}::int[],
      ${sql.param(checked.map((segment) => segment.sourceText))}::text[],
      ${sql.param(checked.map((segment) => segment.targetText))}::text[],
      ${sql.param(checked.map((segment) => segment.targetLocale))}::text[]
    ) as wanted(position, source_text, target_text, target_locale)
    cross join lateral (
      select e.memory_id, e.source_text, extract(epoch from e.created_at)::float8 as created,
        coalesce(e.metadata->>'projectId' = ${input.projectId}, false) as from_project
      from memory_entries e
      where e.memory_id = any(${sql.param([...memoryById.keys()])}::uuid[])
        and md5(e.target_text) = md5(wanted.target_text)
        and e.target_text = wanted.target_text
        and e.source_locale = ${input.sourceLocale.trim().replaceAll("_", "-")}
        and e.target_locale = wanted.target_locale
        and e.review_status = 'approved'
      order by e.source_text = wanted.source_text desc,
        abs(char_length(e.source_text) - char_length(wanted.source_text)), e.id
      limit ${MAX_ENTRIES_PER_STRING}
    ) entry
  `);

  const entriesByPosition = Map.groupBy(rows, (row) => row.position);
  for (const { position, sourceText } of checked) {
    const entries = entriesByPosition.get(position) ?? [];
    const exact = entries.filter((entry) => !hasOtherSource(sourceText, entry.source_text));
    // Another project, a person or an import says that this translation is right for this source.
    if (exact.some((entry) => !entry.from_project)) continue;
    // The string was translated before the other entry, so that one took its translation.
    const best = entries
      .filter(
        (entry) =>
          hasOtherSource(sourceText, entry.source_text) &&
          exact.every((own) => entry.created < own.created),
      )
      .flatMap((entry) => {
        const memory = memoryById.get(entry.memory_id)!;
        const matchPercent = penalizedMemoryMatchScore(
          memoryMatchScore(sourceText, entry.source_text),
          memory.matchPenalty,
        );
        return matchPercent >= memory.suggestionMinScore
          ? [{ sourceText: entry.source_text, matchPercent }]
          : [];
      })
      .toSorted(
        (left, right) =>
          right.matchPercent - left.matchPercent || (left.sourceText < right.sourceText ? -1 : 1),
      )[0];
    if (best) messages[position] = uneditedMatchMessage(best);
  }
  return messages;
}
