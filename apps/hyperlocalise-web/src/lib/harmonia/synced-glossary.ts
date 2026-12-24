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

import {
  concordanceSourceContainsTerm,
  type GlossarySourceTerm,
} from "@/lib/glossary/glossary-term-match";

import type { GlossaryConcept } from "./gen/harmonia/v1/entities_pb";

/** What go-svc answers for one string. Keep in step with `editorCatConcordanceGlossaryLimit`. */
const MAX_TERMS = 20;

export type SyncedGlossaryTerm = {
  id: string;
  source: string;
  target: string;
  forbidden: boolean;
  approved: boolean;
};

type Entry = GlossarySourceTerm & { id: string; priority: number; concept: GlossaryConcept };

/** Finds the terms in a source text. */
export type GlossaryLookup = (sourceText: string) => SyncedGlossaryTerm[];

/**
 * Looks terms up in a project's synced glossaries as `searchConcordanceGlossary` in go-svc does
 * over REST. The web app uses it only offline: its own REST lookup also applies term statuses.
 */
export function createGlossaryLookup(concepts: Iterable<GlossaryConcept>): GlossaryLookup {
  const entries: Entry[] = [];
  for (const concept of concepts)
    for (const { id, term, caseSensitive, includeWordForms } of concept.sources)
      entries.push({
        id,
        sourceTerm: term,
        caseSensitive,
        exactFormOnly: !includeWordForms,
        priority: concept.priority,
        concept,
      });
  entries.sort(
    (a, b) => a.priority - b.priority || a.sourceTerm.localeCompare(b.sourceTerm, "en"),
  );

  return (sourceText) => {
    const text = sourceText.toLowerCase();
    const terms: SyncedGlossaryTerm[] = [];
    // The highest-priority glossary that translates a term hides it in the ones below.
    const translatedAt = new Map<string, number>();
    for (const entry of entries) {
      const key = entry.sourceTerm.toLowerCase();
      if (!text.includes(key) || !concordanceSourceContainsTerm(sourceText, entry)) continue;
      const { targets } = entry.concept;
      for (const target of targets.length > 0 ? targets : [{ term: "", forbidden: false }]) {
        if (terms.length >= MAX_TERMS) return terms;
        if ((translatedAt.get(key) ?? entry.priority) < entry.priority) continue;
        if (target.term && !translatedAt.has(key)) translatedAt.set(key, entry.priority);
        terms.push({
          id: entry.id,
          source: entry.sourceTerm,
          target: target.term,
          forbidden: target.forbidden,
          approved: !target.forbidden && target.term !== "",
        });
      }
    }
    return terms;
  };
}
