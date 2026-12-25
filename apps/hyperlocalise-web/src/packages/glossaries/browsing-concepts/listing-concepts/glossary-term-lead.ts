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
import { glossaryTermUsageStatus } from "@/lib/glossary/glossary-term-properties";

type RankedTerm = { status: string; forbidden: boolean };

/** Usable terms first, in the order they were added, then the flagged ones. */
export function orderTerms<T extends RankedTerm>(terms: readonly T[]): T[] {
  const rank = (term: T) => {
    const status = glossaryTermUsageStatus(term);
    if (status === "preferred") return 0;
    if (status === "admitted" || status === null) return 1;
    return 2;
  };
  return [...terms].sort((left, right) => rank(left) - rank(right));
}

/**
 * The terms a bulk status change in one language touches: each concept's lead term there, the
 * one the table shows first. Its alternatives keep their own statuses (an admitted synonym, a
 * forbidden variant), so a concept's forbidden term is never un-forbidden in bulk.
 */
export function leadTermsForBulkStatus<
  Term extends RankedTerm & { id: string; locale: string },
  Concept extends { id: string; terms: readonly Term[] },
>(
  concepts: readonly Concept[],
  locale: string,
): { terms: { conceptId: string; termId: string }[]; skipped: number } {
  const terms: { conceptId: string; termId: string }[] = [];
  let skipped = 0;
  for (const concept of concepts) {
    const [lead, ...rest] = orderTerms(concept.terms.filter((term) => term.locale === locale));
    if (!lead) continue;
    terms.push({ conceptId: concept.id, termId: lead.id });
    skipped += rest.length;
  }
  return { terms, skipped };
}
