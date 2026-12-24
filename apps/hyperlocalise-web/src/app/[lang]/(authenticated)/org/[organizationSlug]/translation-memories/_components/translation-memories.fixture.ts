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
import { createIntl } from "react-intl";

import type { MemoryRecord } from "@/api/routes/memory/memory.schema";
import type { MemoryCapabilities } from "@/lib/memory/memory-capabilities";

import { NO_MEMORY_FILTERS } from "../store/translation-memories-page-store";
import { buildProjectIdByExternalKey, mapMemoryToListRow, type MemoryListRow } from "./memory-list";

const intl = createIntl({ locale: "en", messages: {} });
const fixedNow = "2026-06-07T12:00:00.000Z";

const projectMap = buildProjectIdByExternalKey([
  {
    id: "project-1",
    externalProviderKind: "phrase",
    externalProjectId: "phrase-project-9",
  },
]);

/** What go-svc lets a manager do with a workspace memory, or without `write`, what a reader may do. */
export function memoryCapabilities({ write = true } = {}): MemoryCapabilities {
  const allowed = { allowed: true, reason: null };
  const changes = write ? allowed : ({ allowed: false, reason: "read_only" } as const);
  return {
    read: allowed,
    search: allowed,
    export: allowed,
    edit: changes,
    review: changes,
    import: changes,
    bulk_mutation: changes,
    archive: changes,
    restore: changes,
    delete: changes,
  };
}

function createApiMemory(overrides: Partial<MemoryRecord> = {}): MemoryRecord {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    organizationId: "org-1",
    createdByUserId: null,
    name: "Product UI",
    description: "Core product translations",
    status: "active",
    source: "native",
    externalProviderKind: null,
    externalProjectId: null,
    externalMemoryId: null,
    localeCoverage: ["en-US", "fr-FR"],
    segmentCount: 1200,
    syncState: null,
    capabilityMode: null,
    segmentCapabilities: {},
    externalUrl: null,
    lastSyncedAt: null,
    lastSyncErrorAt: null,
    lastSyncErrorMessage: null,
    createdAt: fixedNow,
    updatedAt: fixedNow,
    sourceLocales: ["en-US"],
    capabilities: memoryCapabilities({ write: overrides.source !== "external_tms" }),
    ...overrides,
  };
}

export function createMemoryListRow(overrides: Partial<MemoryListRow> = {}): MemoryListRow {
  return {
    ...mapMemoryToListRow(createApiMemory(), projectMap, intl),
    ...overrides,
  };
}

export const translationMemoriesFixture: MemoryListRow[] = [
  createMemoryListRow(),
  mapMemoryToListRow(
    createApiMemory({
      id: "22222222-2222-4222-8222-222222222222",
      name: "Phrase TM",
      description: "Marketing translations",
      source: "external_tms",
      externalProviderKind: "phrase",
      externalProjectId: "phrase-project-9",
      externalMemoryId: "tm-42",
      localeCoverage: ["en-US", "fr-FR", "de-DE", "es-ES"],
      segmentCount: 50_000,
      syncState: "synced",
      capabilityMode: "live_search",
      segmentCapabilities: { search: true },
      externalUrl: "https://phrase.com/tm/42",
      lastSyncedAt: "2026-05-20T12:00:00.000Z",
    }),
    projectMap,
    intl,
  ),
  mapMemoryToListRow(
    createApiMemory({
      id: "33333333-3333-4333-8333-333333333333",
      name: "Crowdin Memory",
      description: "",
      source: "external_tms",
      externalProviderKind: "crowdin",
      externalProjectId: "crowdin-project-1",
      externalMemoryId: "tm-99",
      localeCoverage: ["en-US", "de-DE"],
      segmentCount: 8_500,
      syncState: "error",
      capabilityMode: "synced_import",
      lastSyncErrorAt: "2026-05-19T08:00:00.000Z",
      lastSyncErrorMessage: "Provider API rate limit exceeded",
    }),
    projectMap,
    intl,
  ),
];

export function createEmptyMemoryFormFixture() {
  return {
    name: "",
    description: "",
    importFile: null,
  };
}

/** What the library's page gets for `translationMemoriesFixture`, without filters. */
export const memoryLibraryFixture = {
  memories: translationMemoriesFixture,
  query: { isLoading: false, isError: false, isSuccess: true, error: null },
  hasMore: false,
  isLoadingMore: false,
  sourceCounts: { native: 1, external_tms: 2 },
  totals: {
    data: {
      memories: { native: 1, external_tms: 2 },
      units: 59_700,
      uncountedMemories: 0,
      projects: 4,
    },
    isLoading: false,
    isError: false,
    leavesOutProvider: false,
  },
  filters: NO_MEMORY_FILTERS,
  hasActiveFilters: false,
  activeFilterCount: 0,
  projects: [{ id: "project-1", name: "Product website" }],
  providerKinds: ["crowdin", "phrase"],
  liveProviderKind: null,
  needsTmsProject: false,
};

/** The library's page while nothing matches, or before there is a memory. */
export const emptyMemoryLibraryFixture = {
  ...memoryLibraryFixture,
  memories: [],
  sourceCounts: { native: 0, external_tms: 0 },
  totals: {
    ...memoryLibraryFixture.totals,
    data: {
      memories: { native: 0, external_tms: 0 },
      units: 0,
      uncountedMemories: 0,
      projects: 0,
    },
  },
  projects: [],
  providerKinds: [],
};
