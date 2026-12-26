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
import { canonicalizeLocale, COMMON_LOCALES } from "@/lib/i18n/locales";
import type {
  MemoryLibraryTotals,
  MemoryListQuery,
  MemorySource,
} from "@/lib/go-svc/go-svc-client.types";

import type {
  MemoryLibraryFilters,
  MemoryListRow,
} from "@/packages/memories/browsing-memories/memory-list";

import type { MappedMemory } from "./memory-list-rows";

/** The most languages one search can name (go-svc's `maxMemorySearchLocales`). */
const MAX_SEARCH_LOCALES = 50;
/** A single letter starts the name of too many languages to mean one. */
const MIN_LANGUAGE_NAME_LENGTH = 2;

/** The common languages, also without a region: a TMS often says only `de`. */
const SEARCHABLE_LOCALES = [
  ...new Set(COMMON_LOCALES.flatMap((locale) => [locale.split("-")[0]!, locale])),
];

/** The languages whose name has a word that starts with this text, such as "germ" for German. */
export function localesNamed(
  search: string,
  displayName: (locale: string) => string,
  locales: readonly string[] = SEARCHABLE_LOCALES,
) {
  const text = search.trim().toLocaleLowerCase();
  if (text.length < MIN_LANGUAGE_NAME_LENGTH) return [];
  return locales
    .filter((locale) => {
      const name = displayName(locale).toLocaleLowerCase();
      const at = name.indexOf(text);
      return at === 0 || (at > 0 && !/[\p{L}\p{N}]/u.test(name[at - 1]!));
    })
    .slice(0, MAX_SEARCH_LOCALES);
}

/** The project that the filters ask for, in the workspace and in the TMS that is read live. */
export type MemoryLibraryProject = {
  /** Null when no workspace project is meant, so no stored memory matches. */
  projectId: string | null;
  /** Null when no TMS project is meant, so no memory read live matches. */
  externalProjectId: string | null;
};

/** Finds the chosen project's counterpart, or returns null when any project will do. */
export function memoryLibraryProject(
  filters: Pick<MemoryLibraryFilters, "projectFilter" | "tmsProjectFilter">,
  projects: readonly {
    id: string;
    externalProviderKind?: string | null;
    externalProjectId?: string | null;
  }[],
  liveProviderKind: string | null,
): MemoryLibraryProject | null {
  const linked = projects.filter(
    (project) => liveProviderKind && project.externalProviderKind === liveProviderKind,
  );
  if (filters.projectFilter !== "all") {
    const project = linked.find(({ id }) => id === filters.projectFilter);
    return {
      projectId: filters.projectFilter,
      externalProjectId: project?.externalProjectId ?? null,
    };
  }
  if (liveProviderKind && filters.tmsProjectFilter) {
    const externalProjectId = filters.tmsProjectFilter;
    const project = linked.find((candidate) => candidate.externalProjectId === externalProjectId);
    return { projectId: project?.id ?? null, externalProjectId };
  }
  return null;
}

/**
 * The query for the memories that Hyperlocalise stores. While a TMS is read live, those are only the
 * workspace's own, and the sync filter does not apply.
 */
export function storedMemoriesQuery(
  filters: MemoryLibraryFilters,
  {
    projectId,
    searchLocales,
    live,
  }: { projectId: string | null; searchLocales: readonly string[]; live: boolean },
): MemoryListQuery {
  const search = filters.searchQuery.trim();
  const source = live ? "native" : filters.sourceFilter;
  return {
    ...(search ? { search, searchIn: "all", searchLocale: searchLocales } : {}),
    ...(source !== "all" ? { source: source as MemorySource } : {}),
    ...(projectId ? { projectId, linkedProject: true } : {}),
    ...(filters.providerFilter !== "all" ? { provider: filters.providerFilter } : {}),
    ...(!live && filters.syncFilter !== "all" ? { syncState: filters.syncFilter } : {}),
    ...(filters.accessFilter !== "all" ? { access: filters.accessFilter } : {}),
    ...(filters.draftsOnly ? { hasDrafts: true } : {}),
  };
}

/**
 * Applies the filters to the memories read live from a TMS, by the rules go-svc has for stored ones.
 * People can only view them, and they have no drafts. The project was chosen when they were read.
 */
export function filterLiveMemories<
  Memory extends MemoryListRow & Pick<MappedMemory, "externalMemoryId">,
>(
  memories: readonly Memory[],
  filters: MemoryLibraryFilters,
  searchLocales: readonly string[],
): Memory[] {
  if (filters.accessFilter === "edit" || filters.draftsOnly) return [];
  const words = filters.searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const named = new Set(searchLocales);
  return memories.filter((memory) => {
    if (filters.providerFilter !== "all" && memory.externalProviderKind !== filters.providerFilter)
      return false;
    if (words.length === 0) return true;
    if (memory.localeCoverage.some((locale) => named.has(canonicalizeLocale(locale) ?? locale)))
      return true;
    const texts = [
      memory.name,
      memory.externalProjectName,
      memory.externalProjectId,
      memory.externalMemoryId,
      ...memory.localeCoverage,
    ].flatMap((text) => (text ? [text.toLowerCase()] : []));
    return words.every((word) => texts.some((text) => text.includes(word)));
  });
}

/** Adds the memories of a TMS account to the totals, which it lists without their projects. */
export function addLiveMemoriesToTotals(
  totals: MemoryLibraryTotals,
  liveMemories: readonly Pick<MappedMemory, "segmentCount">[],
): MemoryLibraryTotals {
  const counted = liveMemories.flatMap(({ segmentCount }) => segmentCount ?? []);
  return {
    ...totals,
    memories: { ...totals.memories, external_tms: liveMemories.length },
    units: counted.reduce((sum, count) => sum + count, totals.units),
    uncountedMemories: totals.uncountedMemories + liveMemories.length - counted.length,
  };
}
