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
import { createHash } from "node:crypto";

import {
  toCrowdinGlossaryLanguageId,
  toNativeGlossaryLocale,
} from "@/lib/providers/adapters/crowdin/crowdin-glossary-language";
import type { TmsGlossaryMatch, TmsGlossaryMatchTerm } from "@/lib/go-svc/go-svc-tms-api";
import {
  hasGlossaryExpectedTarget,
  normalizeProviderGlossaryMatch,
  type NormalizedGlossaryConcept,
  type NormalizedGlossaryConceptTerm,
  type NormalizedGlossaryMatch,
} from "@/lib/providers/contracts/glossary-match";
import { normalizedGlossaryTermStatusFromStatus } from "@/lib/providers/contracts/glossary-term-status";

function stableTermId(glossaryId: string, sourceTerm: string, targetLocale: string): string {
  return createHash("sha256")
    .update(`${glossaryId}\0${sourceTerm}\0${targetLocale}`, "utf8")
    .digest("hex");
}

function termInLanguage(terms: TmsGlossaryMatchTerm[], languageId: string) {
  return terms.find((term) => term.language === languageId);
}

function toConceptTerm(
  term: TmsGlossaryMatchTerm,
  preferredLocales: string[],
): NormalizedGlossaryConceptTerm {
  const termStatus = normalizedGlossaryTermStatusFromStatus(term.status);
  return {
    id: term.id,
    locale: toNativeGlossaryLocale(term.language, preferredLocales),
    text: term.text,
    status: term.status,
    forbidden: termStatus.forbidden,
    preferred: termStatus.preferred,
    termType: term.type,
    partOfSpeech: term.partOfSpeech,
    gender: term.gender,
    note: term.note,
  };
}

/** Null when the concept has no term in the source language. */
export function toNormalizedCrowdinGlossaryMatch(input: {
  match: TmsGlossaryMatch;
  index: number;
  resourceId: string;
  glossaryName: string;
  sourceLocale: string;
  targetLocale: string;
}): NormalizedGlossaryMatch | null {
  const { match } = input;
  const source = termInLanguage(match.sourceTerms, toCrowdinGlossaryLanguageId(input.sourceLocale));
  const target = termInLanguage(match.targetTerms, toCrowdinGlossaryLanguageId(input.targetLocale));
  const sourceTerm = source?.text.trim();
  if (!sourceTerm) {
    return null;
  }

  const externalTermId =
    match.sourceTerms[0]?.id ??
    match.targetTerms[0]?.id ??
    stableTermId(input.resourceId, sourceTerm, input.targetLocale);
  const preferredLocales = [input.sourceLocale, input.targetLocale];
  const concept: NormalizedGlossaryConcept = {
    id: match.externalConceptId ?? externalTermId,
    primaryTerm: sourceTerm,
    subject: match.subject,
    definition: match.definition,
    note: match.note,
    glossaryUrl: null,
    translatable: match.translatable,
    sourceTerms: match.sourceTerms.map((term) => toConceptTerm(term, preferredLocales)),
    targetTerms: match.targetTerms.map((term) => toConceptTerm(term, preferredLocales)),
  };

  return normalizeProviderGlossaryMatch({
    sourceTerm,
    targetTerm: match.translatable ? (target?.text.trim() ?? "") : sourceTerm,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    providerKind: "crowdin",
    resourceId: input.resourceId,
    externalResourceId: match.externalGlossaryId,
    externalTermId,
    externalConceptId: match.externalConceptId,
    glossaryName: input.glossaryName,
    rank: 1 - input.index * 0.01,
    status: { status: target?.status ?? source?.status ?? null },
    concept,
  });
}

export function sortCrowdinConcordanceMatches(
  matches: NormalizedGlossaryMatch[],
  limit: number,
): NormalizedGlossaryMatch[] {
  return matches
    .toSorted((left, right) => {
      const leftHasExpectedTarget = hasGlossaryExpectedTarget(left);
      const rightHasExpectedTarget = hasGlossaryExpectedTarget(right);
      if (leftHasExpectedTarget !== rightHasExpectedTarget) {
        return leftHasExpectedTarget ? -1 : 1;
      }
      return right.rank - left.rank;
    })
    .slice(0, limit);
}
