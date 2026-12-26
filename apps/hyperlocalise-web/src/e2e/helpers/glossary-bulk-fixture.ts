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
import { and, asc, eq, isNull } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

/** A glossary's terms as `primary term → locale → stored status`, such as `obsolete`. */
export type GlossaryTermStatuses = Record<string, Record<string, string>>;

/** The ids of a glossary's concepts and their terms, by primary term and then locale. */
export type GlossaryTermIds = Record<string, { conceptId: string; terms: Record<string, string> }>;

async function readLiveTerms(glossaryId: string) {
  return db
    .select({
      conceptId: schema.glossaryConcepts.id,
      primaryTerm: schema.glossaryConcepts.primaryTerm,
      termId: schema.glossaryTerms.id,
      locale: schema.glossaryTerms.locale,
      status: schema.glossaryTerms.status,
      forbidden: schema.glossaryTerms.forbidden,
    })
    .from(schema.glossaryConcepts)
    .leftJoin(
      schema.glossaryTerms,
      and(
        eq(schema.glossaryTerms.conceptId, schema.glossaryConcepts.id),
        isNull(schema.glossaryTerms.archivedAt),
      ),
    )
    .where(
      and(
        eq(schema.glossaryConcepts.glossaryId, glossaryId),
        isNull(schema.glossaryConcepts.archivedAt),
      ),
    )
    .orderBy(asc(schema.glossaryConcepts.primaryTerm), asc(schema.glossaryTerms.locale));
}

/**
 * Each live term's stored status. A forbidden term reads `<status>+forbidden`, so a test sees
 * both fields the usage status is made of.
 */
export async function readTermStatuses(glossaryId: string): Promise<GlossaryTermStatuses> {
  const statuses: GlossaryTermStatuses = {};
  for (const row of await readLiveTerms(glossaryId)) {
    const terms = (statuses[row.primaryTerm] ??= {});
    if (row.locale && row.status) {
      terms[row.locale] = row.forbidden ? `${row.status}+forbidden` : row.status;
    }
  }
  return statuses;
}

/** The ids of each live concept and its terms. */
export async function readTermIds(glossaryId: string): Promise<GlossaryTermIds> {
  const ids: GlossaryTermIds = {};
  for (const row of await readLiveTerms(glossaryId)) {
    const concept = (ids[row.primaryTerm] ??= { conceptId: row.conceptId, terms: {} });
    if (row.locale && row.termId) {
      concept.terms[row.locale] = row.termId;
    }
  }
  return ids;
}

/** How many live concepts and terms a glossary has. */
export async function countConceptsAndTerms(glossaryId: string) {
  const statuses = await readTermStatuses(glossaryId);
  return {
    concepts: Object.keys(statuses).length,
    terms: Object.values(statuses).reduce((sum, terms) => sum + Object.keys(terms).length, 0),
  };
}
