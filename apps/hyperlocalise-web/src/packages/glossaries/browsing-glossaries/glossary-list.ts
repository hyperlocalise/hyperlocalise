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
import type { ReactElement, ReactNode } from "react";

/** One glossary in the list. */
export type GlossaryListRow = {
  id: string;
  /** Null for a glossary that can't be opened here. */
  detailId: string | null;
  name: string;
  /** The icon people picked. Null while it keeps the automatic one of its id. */
  icon: ProjectIcon | null;
  description: string;
  source: "native" | "external_tms";
  externalProviderKind: string | null;
  /** The glossary's page in the TMS. */
  externalUrl: string | null;
  sourceLocale: string;
  localeCoverage: string[];
  /** Shortened, such as "4.2k". */
  termCountLabel: string;
  /** How many projects use it. Null when the TMS doesn't say. */
  projectCount: number | null;
  externalProjectId: string | null;
  externalProjectName: string | null;
  /** The project here that is linked to the one in the TMS. */
  projectLinkId: string | null;
  /** Who last changed the glossary, or the sync that did. Null when unknown. */
  updatedBy: string | null;
  /** Exact times to sort by; null when the provider does not say. */
  createdAtIso: string | null;
  updatedAtIso: string | null;
};

export type GlossarySort =
  | "created_desc"
  | "updated_desc"
  | "updated_asc"
  | "name_asc"
  | "name_desc";

export type GlossaryFilterValues = {
  projectId: string | null;
  locale: string | null;
  source: "native" | "external_tms" | null;
};
export type GlossaryFilterField = keyof GlossaryFilterValues;

export type GlossaryCreateForm = {
  name: string;
  description: string;
  sourceLocale: string;
  projectIds: string[];
};

export type GlossaryCreateErrors = {
  name?: string;
};

/** The app makes the links, because it knows its addresses. */
export type GlossaryListLinks = {
  glossary: (props: { glossaryId: string; children: ReactNode }) => ReactNode;
  /** An empty link to a project, which the list fills. */
  project: (projectId: string) => ReactElement;
  /** An empty link to the page where people connect a TMS. */
  integrations: ReactElement;
};

/** How loading one of the lists goes. */
export type GlossaryListQuery = {
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  refetch?: () => void;
};

const PROVIDER_LABELS: Record<string, string> = {
  crowdin: "Crowdin",
  smartling: "Smartling",
  phrase: "Phrase",
  lokalise: "Lokalise",
};

export function providerLabel(kind: string) {
  return PROVIDER_LABELS[kind] ?? kind;
}

function compareGlossaryRows(left: GlossaryListRow, right: GlossaryListRow, sort: GlossarySort) {
  const byName = (left: GlossaryListRow, right: GlossaryListRow) =>
    left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
  // An unknown time sorts last either way.
  const byTime = (left: string | null, right: string | null, direction: 1 | -1) => {
    if (left === right) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    return direction * (Date.parse(left) - Date.parse(right));
  };
  switch (sort) {
    case "name_asc":
      return byName(left, right);
    case "name_desc":
      return byName(right, left);
    // Rows without a time, or with the same one, keep the order they loaded in.
    case "created_desc":
      return byTime(left.createdAtIso, right.createdAtIso, -1);
    case "updated_asc":
      return byTime(left.updatedAtIso, right.updatedAtIso, 1);
    case "updated_desc":
      return byTime(left.updatedAtIso, right.updatedAtIso, -1);
  }
}

export function sortGlossaryRows(rows: readonly GlossaryListRow[], sort: GlossarySort) {
  return [...rows].sort((left, right) => compareGlossaryRows(left, right, sort));
}

/**
 * Puts Workspace and TMS glossaries, which load in separate pages, in one order. A list with more
 * pages can still add rows after its last one, so rows past that point wait: loading more then
 * only adds to the end. `nextList` is the index of the list to load from next.
 */
export function mergeGlossaryPages(
  lists: readonly { rows: readonly GlossaryListRow[]; hasMore: boolean }[],
  sort: GlossarySort,
): { rows: GlossaryListRow[]; nextList: number | null } {
  const merged = sortGlossaryRows(
    lists.flatMap((list) => list.rows),
    sort,
  );
  let next: { index: number; end: GlossaryListRow } | null = null;
  for (const [index, list] of lists.entries()) {
    if (!list.hasMore) continue;
    const end = sortGlossaryRows(list.rows, sort).at(-1);
    // Filters can leave nothing of a page read live from a TMS. Hiding every other row until a
    // match loads would look like an empty library, so show what there is.
    if (!end) return { rows: merged, nextList: index };
    if (!next || compareGlossaryRows(end, next.end, sort) < 0) next = { index, end };
  }
  if (!next) return { rows: merged, nextList: null };
  const { index, end } = next;
  // Equal rows keep the order of their lists, so those of a later list wait too.
  const laterRows = new Set(lists.slice(index + 1).flatMap((list) => list.rows));
  return {
    rows: merged.filter((row) => {
      const order = compareGlossaryRows(row, end, sort);
      return order < 0 || (order === 0 && !laterRows.has(row));
    }),
    nextList: index,
  };
}
