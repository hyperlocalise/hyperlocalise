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
import type { TableSort } from "@/components/ui/table-column-layout";

/** The person's own columns, the same in every glossary. Saved views of concepts keep them too. */
export const GLOSSARY_CONCEPTS_TABLE_ID = "glossary-concepts";

type ConceptSortQuery = {
  sort: "primary_term" | "term" | "review_status" | "updated_at";
  /** For the sort `term`. */
  sortLocale?: string;
  sortDir: "asc" | "desc";
};

export const DEFAULT_CONCEPT_SORT: TableSort = { columnId: "source", descending: false };

const LANGUAGE_COLUMN = "language:";

/** The column with the terms of one target language. */
export const languageColumnId = (locale: string) => `${LANGUAGE_COLUMN}${locale}`;

export const languageOfColumn = (columnId: string) =>
  columnId.startsWith(LANGUAGE_COLUMN) ? columnId.slice(LANGUAGE_COLUMN.length) : undefined;

const COLUMN_SORTS: Record<string, ConceptSortQuery["sort"]> = {
  source: "primary_term",
  review: "review_status",
  updated: "updated_at",
};

/** What to ask the service for, to list concepts in this order. */
export function conceptSortQuery({ columnId, descending }: TableSort): ConceptSortQuery {
  const locale = languageOfColumn(columnId);
  return {
    ...(locale
      ? { sort: "term", sortLocale: locale }
      : { sort: COLUMN_SORTS[columnId] ?? "primary_term" }),
    sortDir: descending ? "desc" : "asc",
  };
}

/** A saved order, or the usual one when the list can't sort that way any more. */
export function readConceptSort(
  columnId: unknown,
  sortDir: unknown,
  locales: readonly string[],
): TableSort {
  // Before every heading sorted, a view held only the direction.
  if (columnId === "desc") return { ...DEFAULT_CONCEPT_SORT, descending: true };
  if (typeof columnId !== "string") return DEFAULT_CONCEPT_SORT;
  const locale = languageOfColumn(columnId);
  const isKnown =
    locale === undefined ? Object.hasOwn(COLUMN_SORTS, columnId) : locales.includes(locale);
  return isKnown ? { columnId, descending: sortDir === "desc" } : DEFAULT_CONCEPT_SORT;
}
