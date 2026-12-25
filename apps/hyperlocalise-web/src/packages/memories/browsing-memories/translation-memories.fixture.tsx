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
import { NO_MEMORY_FILTERS, type MemoryListLinks, type MemoryListRow } from "./memory-list";

/** What go-svc lets a manager do with a workspace memory, or without `write`, what a reader may do. */
export function memoryCapabilities({ write = true } = {}) {
  return {
    export: { allowed: true },
    edit: { allowed: write },
    delete: { allowed: write },
  } satisfies MemoryListRow["capabilities"];
}

export function createMemoryListRow(overrides: Partial<MemoryListRow> = {}): MemoryListRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Product UI",
    description: "Core product translations",
    descriptionValue: "Core product translations",
    source: "native",
    externalProviderKind: null,
    externalUrl: null,
    isLive: false,
    localeCoverage: ["en-US", "fr-FR"],
    sourceLocales: ["en-US"],
    sourceLocale: null,
    targetLocales: [],
    segmentCount: 1200,
    segmentCountLabel: "1.2k",
    capabilities: memoryCapabilities({ write: overrides.source !== "external_tms" }),
    projectCount: 0,
    externalProjectId: null,
    externalProjectName: null,
    projectLinkId: null,
    ...overrides,
  };
}

export const translationMemoriesFixture: MemoryListRow[] = [
  createMemoryListRow(),
  createMemoryListRow({
    id: "22222222-2222-4222-8222-222222222222",
    name: "Phrase TM",
    description: "Marketing translations",
    descriptionValue: "Marketing translations",
    source: "external_tms",
    externalProviderKind: "phrase",
    externalProjectId: "phrase-project-9",
    externalUrl: "https://phrase.com/tm/42",
    localeCoverage: ["en-US", "fr-FR", "de-DE", "es-ES"],
    segmentCount: 50_000,
    segmentCountLabel: "50.0k",
    projectLinkId: "project-1",
  }),
  createMemoryListRow({
    id: "33333333-3333-4333-8333-333333333333",
    name: "Crowdin Memory",
    description: "No description",
    descriptionValue: "",
    source: "external_tms",
    externalProviderKind: "crowdin",
    externalProjectId: "crowdin-project-1",
    localeCoverage: ["en-US", "de-DE"],
    segmentCount: 8_500,
    segmentCountLabel: "8.5k",
  }),
];

export const memoryLinksFixture: MemoryListLinks = {
  memory: ({ memoryId, children }) => (
    <a href={`/org/acme/translation-memories/${memoryId}`}>{children}</a>
  ),
  exportMemory: (memoryId) => <a href={`/org/acme/translation-memories/${memoryId}?open=export`} />,
  importHistory: (memoryId) => (
    <a href={`/org/acme/translation-memories/${memoryId}?open=import-history`} />
  ),
  project: ({ projectId, className }) => (
    <a href={`/org/acme/projects/${projectId}`} className={className} />
  ),
  integrations: <a href="/org/acme/integrations" />,
};

/** What the library's page gets for `translationMemoriesFixture`, without filters. */
export const memoryLibraryFixture = {
  links: memoryLinksFixture,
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
  projects: [{ id: "project-1", name: "Product website" }],
  tmsProjects: null,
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
