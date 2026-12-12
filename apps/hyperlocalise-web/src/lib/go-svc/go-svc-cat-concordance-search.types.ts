/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

/** Which side of an entry, term or string a free-text concordance search matches. */
export type CatConcordanceSearchScope = "source" | "target" | "both";

export interface CatConcordanceSearchBody {
  sourceLocale: string;
  targetLocale: string;
  query: string;
  scope: CatConcordanceSearchScope;
}

/**
 * An approved or pending entry of one of the project's translation memories that contains the
 * phrase. `needsReview` marks a pending one.
 */
export interface CatTmSearchEntry {
  id: string;
  memoryId: string;
  memoryName: string;
  sourceText: string;
  targetText: string;
  sourceLocale: string;
  targetLocale: string;
  provenance: string;
  /** ISO timestamp of the entry's last change. */
  updatedAt: string;
  modifiedByName: string | null;
  needsReview?: boolean;
}

/** A term of one of the project's glossaries; `targetTerm` is empty when it has no translation. */
export interface CatGlossarySearchTerm {
  conceptId: string;
  glossaryName: string;
  sourceTerm: string;
  targetTerm: string;
  forbidden: boolean;
}

/** A string already translated in the project. */
export interface CatTranslatedStringMatch {
  translationKeyId: string;
  key: string;
  sourceText: string;
  targetText: string;
  status: string;
  /** ISO timestamp of the translation's last change. */
  updatedAt: string;
}

export interface CatConcordanceSearchResponse {
  translationMemoryEntries: CatTmSearchEntry[];
  glossaryTerms: CatGlossarySearchTerm[];
  translatedStrings: CatTranslatedStringMatch[];
}
