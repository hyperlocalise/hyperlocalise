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
import type { TmsGlossaryMatch } from "@/lib/go-svc/go-svc-tms-api";
import { isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  sortCrowdinConcordanceMatches,
  toNormalizedCrowdinGlossaryMatch,
} from "@/lib/providers/adapters/crowdin/crowdin-glossary-concordance";
import {
  searchTmsGlossary,
  searchTmsMemory,
  type TmsMatchQuery,
} from "@/lib/providers/capabilities/tms-match-search";
import {
  normalizeProviderGlossaryMatch,
  type NormalizedGlossaryMatch,
} from "@/lib/providers/contracts/glossary-match";
import {
  normalizeProviderTranslationMemoryMatch,
  type NormalizedTranslationMemoryMatch,
} from "@/lib/providers/contracts/translation-memory-match";
import type { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";

const GLOSSARY_LIMIT = 20;
const TRANSLATION_MEMORY_LIMIT = 10;

type LiveConcordance = {
  glossaryTerms: NormalizedGlossaryMatch[];
  translationMemoryMatches: NormalizedTranslationMemoryMatch[];
};

type LiveConcordanceInput = Omit<TmsMatchQuery, "expressions"> & {
  externalProjectId: string;
  sourceText: string;
};

/** What a Crowdin or Lokalise project's own glossaries and memories hold for a source text. */
export async function searchLiveConcordance(
  input: LiveConcordanceInput,
): Promise<Result<LiveConcordance, TmsProviderLiveError>> {
  const query = { ...input, expressions: [input.sourceText] };
  const [glossary, memory] = await Promise.all([
    searchTmsGlossary({ ...query, checkTranslatable: true }),
    searchTmsMemory({ ...query, limit: TRANSLATION_MEMORY_LIMIT }),
  ]);
  if (isErr(glossary)) {
    return glossary;
  }
  if (isErr(memory)) {
    return memory;
  }

  const { providerKind } = input.credential;
  return ok({
    glossaryTerms:
      providerKind === "crowdin"
        ? crowdinGlossaryTerms(glossary.value, input)
        : projectGlossaryTerms(glossary.value, input),
    translationMemoryMatches: memory.value.map((match, index) =>
      normalizeProviderTranslationMemoryMatch({
        sourceText: match.sourceText,
        targetText: match.targetText,
        sourceLocale: input.sourceLocale,
        targetLocale: input.targetLocale,
        matchScore: match.matchScore,
        providerKind,
        resourceId: match.externalMemoryId,
        externalResourceId: match.externalMemoryId,
        externalSegmentId: match.externalSegmentId,
        memoryName: match.memoryName,
        rank: 1 - index * 0.01,
      }),
    ),
  });
}

function crowdinGlossaryTerms(matches: TmsGlossaryMatch[], input: LiveConcordanceInput) {
  const terms = matches.flatMap((match, index) => {
    const term = toNormalizedCrowdinGlossaryMatch({
      match,
      index,
      resourceId: match.externalGlossaryId,
      glossaryName: match.glossaryName,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
    });
    return term ? [term] : [];
  });
  return sortCrowdinConcordanceMatches(terms, GLOSSARY_LIMIT);
}

function projectGlossaryTerms(matches: TmsGlossaryMatch[], input: LiveConcordanceInput) {
  return matches.slice(0, GLOSSARY_LIMIT).flatMap((match, index) => {
    const source = match.sourceTerms[0];
    const target = match.targetTerms[0];
    if (!source || !target) {
      return [];
    }
    return [
      normalizeProviderGlossaryMatch({
        sourceTerm: source.text,
        targetTerm: target.text,
        sourceLocale: input.sourceLocale,
        targetLocale: input.targetLocale,
        description: source.description,
        caseSensitive: match.caseSensitive,
        providerKind: input.credential.providerKind,
        resourceId: match.externalGlossaryId,
        externalResourceId: match.externalGlossaryId,
        externalTermId: source.id,
        glossaryName: match.glossaryName,
        rank: 1 - index * 0.01,
        status: { forbidden: match.forbidden },
      }),
    ];
  });
}
