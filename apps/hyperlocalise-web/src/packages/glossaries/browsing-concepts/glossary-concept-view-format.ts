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
  glossaryGenderValues,
  glossaryPartOfSpeechValues,
  glossaryTermStatusValues,
  glossaryTermTypeValues,
  glossaryTermUsageStatusValues,
} from "@/lib/glossary/glossary-term-properties";
import type { SavedViewFormat } from "@/packages/workspace/saving-views/saved-view";

import {
  EMPTY_CONCEPT_FILTERS,
  type ConceptFilters,
  type ConceptListState,
} from "./concept-list-store";
import { DEFAULT_CONCEPT_SORT, readConceptSort } from "./concept-sort";

const MODIFIED_PRESETS = ["24h", "7d", "30d"] as const;

/** The saved value when the list still knows it, or no filter. */
function known<T extends string>(values: readonly T[], saved: unknown): T | "" {
  return values.find((value) => value === saved) ?? "";
}

function text(saved: unknown) {
  return typeof saved === "string" ? saved : "";
}

function readFilters(saved: Readonly<Record<string, unknown>>): ConceptFilters {
  return {
    ...EMPTY_CONCEPT_FILTERS,
    locale: text(saved.locale),
    author: text(saved.author),
    // The period itself, so "Last 7 days" still means that next week.
    modified: known(MODIFIED_PRESETS, saved.modified),
    linguisticStatus: known(glossaryTermStatusValues, saved.linguisticStatus),
    partOfSpeech: known(glossaryPartOfSpeechValues, saved.partOfSpeech),
    termType: known(glossaryTermTypeValues, saved.termType),
    gender: known(glossaryGenderValues, saved.gender),
  };
}

/**
 * How a view of a glossary's concepts is saved. All glossaries share their views, except that a
 * view of one language only shows in glossaries that have it.
 */
export function glossaryConceptViewFormat(
  locales: readonly string[],
): SavedViewFormat<ConceptListState> {
  return {
    write: ({ search, usageStatus, filters, sort }) => ({
      ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(usageStatus ? { usageStatus } : {}),
      ...(sort.columnId !== DEFAULT_CONCEPT_SORT.columnId || sort.descending
        ? { sort: sort.columnId, sortDir: sort.descending ? "desc" : "asc" }
        : {}),
    }),
    read: (saved) => {
      const filters = readFilters(saved);
      if (filters.locale && !locales.includes(filters.locale)) return null;
      return {
        search: text(saved.search),
        usageStatus: known(glossaryTermUsageStatusValues, saved.usageStatus),
        filters,
        sort: readConceptSort(saved.sort, saved.sortDir, locales),
      };
    },
  };
}
