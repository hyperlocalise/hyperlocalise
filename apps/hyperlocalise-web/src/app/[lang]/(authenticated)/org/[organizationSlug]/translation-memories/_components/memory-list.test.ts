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
import { describe, expect, it } from "vite-plus/test";

import { effectiveWorkspaceSyncFilter } from "../../_components/workspace-filter-params";
import {
  buildProjectIdByExternalKey,
  externalProjectLookupKey,
  filterMemoryListRows,
  mapLiveTmsProviderMemoryToListRow,
  mapMemoryToListRow,
} from "./memory-list";

const intl = createIntl({ locale: "en", messages: {} });

describe("memory-list", () => {
  it("maps native and provider memories with project links", () => {
    const projectMap = buildProjectIdByExternalKey([
      {
        id: "project-1",
        externalProviderKind: "phrase",
        externalProjectId: "phrase-project-9",
      },
    ]);

    const native = mapMemoryToListRow(
      {
        id: "mem-native",
        organizationId: "org-1",
        createdByUserId: null,
        name: "Product UI",
        description: "",
        status: "active",
        source: "native",
        externalProviderKind: null,
        externalProjectId: null,
        externalMemoryId: null,
        localeCoverage: ["en", "de"],
        segmentCount: 1200,
        syncState: null,
        capabilityMode: null,
        segmentCapabilities: {},
        externalUrl: null,
        lastSyncedAt: null,
        lastSyncErrorAt: null,
        lastSyncErrorMessage: null,
        projectCount: 1,
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-01T00:00:00.000Z",
      },
      projectMap,
      intl,
    );

    const provider = mapMemoryToListRow(
      {
        id: "mem-provider",
        organizationId: "org-1",
        createdByUserId: null,
        name: "Phrase TM",
        description: "Marketing",
        status: "active",
        source: "external_tms",
        externalProviderKind: "phrase",
        externalProjectId: "phrase-project-9",
        externalMemoryId: "tm-42",
        localeCoverage: ["en", "fr", "de", "es"],
        segmentCount: 50_000,
        syncState: "synced",
        capabilityMode: "live_search",
        segmentCapabilities: { search: true },
        externalUrl: "https://phrase.com/tm/42",
        lastSyncedAt: "2026-05-20T12:00:00.000Z",
        lastSyncErrorAt: null,
        lastSyncErrorMessage: null,
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-20T12:00:00.000Z",
      },
      projectMap,
      intl,
    );

    expect(native.capabilityLabel).toBe("Workspace managed");
    expect(native.localeSummary).toBe("en, de");
    expect(native.segmentCountLabel).toBe("1.2k");
    expect(native.projectCount).toBe(1);
    expect(provider.capabilityLabel).toBe("Live search");
    expect(provider.localeSummary).toBe("en, fr, de +1");
    expect(provider.segmentCountLabel).toBe("50.0k");
    expect(provider.projectLinkId).toBe("project-1");
    expect(externalProjectLookupKey("phrase", "phrase-project-9")).toBe("phrase:phrase-project-9");
  });

  it("keeps live provider memories when sync filters are ignored", () => {
    const liveMemory = mapLiveTmsProviderMemoryToListRow(
      {
        id: "phrase:tm:tm-42",
        name: "Phrase TM",
        description: "Marketing",
        sourceLocale: "en",
        externalProjectId: "phrase-project-9",
        projectName: "Marketing",
        localeCoverage: ["en", "fr"],
        segmentCount: 50_000,
        externalUrl: "https://phrase.com/tm/42",
      },
      "phrase",
      intl,
    );

    const syncedFilter = effectiveWorkspaceSyncFilter("synced", true);
    const filtered = filterMemoryListRows([liveMemory], {
      searchQuery: "",
      sourceFilter: "all",
      providerFilter: "all",
      syncFilter: syncedFilter,
    });

    expect(liveMemory.syncState).toBeNull();
    expect(syncedFilter).toBe("all");
    expect(filtered).toEqual([liveMemory]);
  });

  it("filters materialized memories by sync state when sync filters apply", () => {
    const projectMap = buildProjectIdByExternalKey([]);
    const synced = mapMemoryToListRow(
      {
        id: "mem-synced",
        organizationId: "org-1",
        createdByUserId: null,
        name: "Synced TM",
        description: "",
        status: "active",
        source: "external_tms",
        externalProviderKind: "phrase",
        externalProjectId: "phrase-project-9",
        externalMemoryId: "tm-1",
        localeCoverage: ["en"],
        segmentCount: 10,
        syncState: "synced",
        capabilityMode: "live_search",
        segmentCapabilities: {},
        externalUrl: null,
        lastSyncedAt: "2026-05-20T12:00:00.000Z",
        lastSyncErrorAt: null,
        lastSyncErrorMessage: null,
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-20T12:00:00.000Z",
      },
      projectMap,
      intl,
    );
    const stale = mapMemoryToListRow(
      {
        id: "mem-stale",
        organizationId: "org-1",
        createdByUserId: null,
        name: "Stale TM",
        description: "",
        status: "active",
        source: "external_tms",
        externalProviderKind: "phrase",
        externalProjectId: "phrase-project-9",
        externalMemoryId: "tm-2",
        localeCoverage: ["en"],
        segmentCount: 10,
        syncState: "stale",
        capabilityMode: "live_search",
        segmentCapabilities: {},
        externalUrl: null,
        lastSyncedAt: "2026-05-01T12:00:00.000Z",
        lastSyncErrorAt: null,
        lastSyncErrorMessage: null,
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-01T12:00:00.000Z",
      },
      projectMap,
      intl,
    );

    expect(
      filterMemoryListRows([synced, stale], {
        searchQuery: "",
        sourceFilter: "all",
        providerFilter: "all",
        syncFilter: effectiveWorkspaceSyncFilter("synced", false),
      }).map((memory) => memory.id),
    ).toEqual(["mem-synced"]);
  });
});
