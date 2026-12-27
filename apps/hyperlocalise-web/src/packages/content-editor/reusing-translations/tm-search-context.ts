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
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { createContext, useContext } from "react";

/** Which side of an entry to look in. */
export type ContentEditorTmSearchScope = "both" | "source" | "target";

export type ContentEditorTmSearchEntry = {
  id: string;
  memoryName: string;
  sourceText: string;
  targetText: string;
  sourceLocale: string;
  targetLocale: string;
  updatedAt: string;
  modifiedByName?: string | null;
  needsReview?: boolean;
};

export type ContentEditorGlossarySearchTerm = {
  conceptId: string;
  glossaryName: string;
  /** Left out by older services. */
  glossaryId?: string;
  /** Left out while the glossary keeps the automatic icon of its id. */
  glossaryIcon?: ProjectIcon;
  sourceTerm: string;
  targetTerm: string;
  forbidden: boolean;
};

export type ContentEditorTranslatedStringMatch = {
  translationKeyId: string;
  key: string;
  sourceText: string;
  targetText: string;
  updatedAt: string;
};

export type ContentEditorTmSearchResults = {
  translationMemoryEntries: ContentEditorTmSearchEntry[];
  glossaryTerms: ContentEditorGlossarySearchTerm[];
  translatedStrings: ContentEditorTranslatedStringMatch[];
};

export type ContentEditorTmSearch = {
  /** The languages of the open file and its translation. */
  sourceLocale?: string;
  targetLocale?: string;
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
