"use client";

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
import { createContext, useContext } from "react";

import type {
  CatConcordanceSearchScope,
  CatGlossarySearchTerm,
  CatTmSearchEntry,
  CatTranslatedStringMatch,
} from "@/lib/go-svc/go-svc-cat-concordance-search.types";

export type ContentEditorTmSearchScope = CatConcordanceSearchScope;

export type ContentEditorTmSearchEntry = Pick<
  CatTmSearchEntry,
  | "id"
  | "memoryName"
  | "sourceText"
  | "targetText"
  | "sourceLocale"
  | "targetLocale"
  | "updatedAt"
  | "modifiedByName"
  | "needsReview"
>;

export type ContentEditorGlossarySearchTerm = Pick<
  CatGlossarySearchTerm,
  "conceptId" | "glossaryName" | "sourceTerm" | "targetTerm" | "forbidden"
>;

export type ContentEditorTranslatedStringMatch = Pick<
  CatTranslatedStringMatch,
  "translationKeyId" | "key" | "sourceText" | "targetText" | "updatedAt"
>;

export type ContentEditorTmSearchResults = {
  translationMemoryEntries: ContentEditorTmSearchEntry[];
  glossaryTerms: ContentEditorGlossarySearchTerm[];
  translatedStrings: ContentEditorTranslatedStringMatch[];
};

export type ContentEditorTmSearch = {
  search: (input: {
    query: string;
    scope: ContentEditorTmSearchScope;
    signal?: AbortSignal;
  }) => Promise<ContentEditorTmSearchResults>;
};

/** Free-text concordance search for the open file; null where it is not offered. */
export const ContentEditorTmSearchContext = createContext<ContentEditorTmSearch | null>(null);

export function useContentEditorTmSearch() {
  return useContext(ContentEditorTmSearchContext);
}
