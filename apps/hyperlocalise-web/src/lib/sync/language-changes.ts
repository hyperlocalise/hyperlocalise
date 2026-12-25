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

import { schema, type DatabaseClient } from "@/lib/database/client";

type LanguageChangeScope = { organizationId: string; actorUserId?: string | null };

/** More concepts than this in one call are logged as one reset. Mirrors `internal/languagelog`. */
const CONCEPTS_RESET_THRESHOLD = 1000;

const attribution = ({ organizationId, actorUserId }: LanguageChangeScope) => ({
  organizationId,
  // Without a person, the column defaults read the transaction's sync tags.
  ...(actorUserId ? { actorKind: "user" as const, actorUserId } : {}),
});

/**
 * Logs glossary concepts that were added, changed or deleted, or whose terms were, for the Harmonia
 * change log. No trigger does it for these tables, so call it in the transaction that writes
 * `glossary_concepts` or `glossary_terms`. Mirrors `internal/languagelog` in Go.
 */
export async function recordGlossaryConceptChanges(
  tx: DatabaseClient,
  {
    glossaryId,
    conceptIds,
    ...scope
  }: LanguageChangeScope & { glossaryId: string; conceptIds: readonly string[] },
): Promise<void> {
  if (conceptIds.length === 0) return;
  if (conceptIds.length > CONCEPTS_RESET_THRESHOLD)
    return recordGlossaryReset(tx, { ...scope, glossaryId });
  await tx.insert(schema.syncChanges).values(
    conceptIds.map((entityId) => ({
      ...attribution(scope),
      topic: `glossary:${glossaryId}`,
      entityKind: "glossary_concept" as const,
      entityId,
    })),
  );
}

/** Makes clients read all terms of a glossary again, as after it was deleted. */
export async function recordGlossaryReset(
  tx: DatabaseClient,
  { glossaryId, ...scope }: LanguageChangeScope & { glossaryId: string },
): Promise<void> {
  await tx.insert(schema.syncChanges).values({
    ...attribution(scope),
    topic: `glossary:${glossaryId}`,
    entityKind: "reset",
    resetFamily: "language",
  });
}

/** Logs a dictionary whose words, status or shared locales changed, or that was deleted. */
export async function recordDictionaryChange(
  tx: DatabaseClient,
  { dictionaryId, ...scope }: LanguageChangeScope & { dictionaryId: string },
): Promise<void> {
  await tx.insert(schema.syncChanges).values({
    ...attribution(scope),
    topic: `dictionary:${dictionaryId}`,
    entityKind: "dictionary",
    entityId: dictionaryId,
  });
}
