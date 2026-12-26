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
import type {
  ContentEditorGlossaryTerm,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";

export type ContentEditorConcordanceForAiRecommendation = {
  glossaryTerms: ContentEditorGlossaryTerm[];
  translationMemoryMatches: ContentEditorTranslationMemoryMatch[];
};

export type ContentEditorRecommendationConcordanceContext = {
  glossaryTerms: Array<{
    sourceTerm: string;
    targetTerm: string;
    targetLocale: string;
    forbidden?: boolean | null;
    description?: string | null;
  }>;
  translationMemoryMatches: Array<{
    sourceText: string;
    targetText: string;
    targetLocale: string;
  }>;
};

export function mapCatConcordanceForAiRecommendation(
  concordance: ContentEditorConcordanceForAiRecommendation,
  targetLocale: string,
): ContentEditorRecommendationConcordanceContext {
  return {
    glossaryTerms: concordance.glossaryTerms
      .filter((term) => term.target.trim().length > 0)
      .map((term) => ({
        sourceTerm: term.source,
        targetTerm: term.target,
        targetLocale,
        forbidden: term.forbidden,
        description: null,
      })),
    translationMemoryMatches: concordance.translationMemoryMatches
      // A match borrowed from another language would teach the AI that language's wording.
      .filter((match) => match.matchLocale === undefined)
      .map((match) => ({
        sourceText: match.sourceText,
        // The pair as the memory has it, so the two texts agree.
        targetText: match.originalTargetText ?? match.targetText,
        targetLocale,
      })),
  };
}
