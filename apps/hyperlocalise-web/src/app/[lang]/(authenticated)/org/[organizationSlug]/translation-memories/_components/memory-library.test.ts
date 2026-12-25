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
import { describe, expect, it } from "vite-plus/test";

import { NO_MEMORY_FILTERS } from "@/packages/memories/browsing-memories/memory-list";
import { createMemoryListRow } from "@/packages/memories/browsing-memories/translation-memories.fixture";

import {
  addLiveMemoriesToTotals,
  filterLiveMemories,
  localesNamed,
  memoryLibraryProject,
  storedMemoriesQuery,
} from "./memory-library";

const NAMES: Record<string, string> = {
  "de-DE": "German (Germany)",
  "fr-FR": "French (France)",
  "hy-AM": "Armenian",
};
const named = (search: string) =>
  localesNamed(search, (locale) => NAMES[locale]!, Object.keys(NAMES));

describe("localesNamed", () => {
  it("finds languages by the start of a word in their name", () => {
    expect(named("germ")).toEqual(["de-DE"]);
    expect(named(" FRANCE ")).toEqual(["fr-FR"]);
    expect(named("french (fr")).toEqual(["fr-FR"]);
    // "men" is inside Armenian, and a single letter means no language.
    expect(named("men")).toEqual([]);
    expect(named("g")).toEqual([]);
  });
});

describe("memoryLibraryProject", () => {
  const projects = [
    { id: "website", externalProviderKind: "crowdin", externalProjectId: "77" },
    { id: "docs", externalProviderKind: null, externalProjectId: null },
  ];
  const project = (filters: Partial<typeof NO_MEMORY_FILTERS>, live: string | null = "crowdin") =>
    memoryLibraryProject({ ...NO_MEMORY_FILTERS, ...filters }, projects, live);

  it("finds the counterpart of a project, or says there is none", () => {
    expect(project({})).toBeNull();
    expect(project({ projectFilter: "website" })).toEqual({
      projectId: "website",
      externalProjectId: "77",
    });
    expect(project({ projectFilter: "docs" })).toEqual({
      projectId: "docs",
      externalProjectId: null,
    });
    expect(project({ tmsProjectFilter: "77" })).toEqual({
      projectId: "website",
      externalProjectId: "77",
    });
    expect(project({ tmsProjectFilter: "99" })).toEqual({
      projectId: null,
      externalProjectId: "99",
    });
    expect(project({ projectFilter: "website" }, null)?.externalProjectId).toBeNull();
  });
});

describe("storedMemoriesQuery", () => {
  const filters = {
    ...NO_MEMORY_FILTERS,
    searchQuery: " french ",
    sourceFilter: "external_tms",
    providerFilter: "phrase",
    syncFilter: "error",
    accessFilter: "view" as const,
    draftsOnly: true,
  };

  it("combines every filter", () => {
    expect(
      storedMemoriesQuery(NO_MEMORY_FILTERS, { projectId: null, searchLocales: [], live: false }),
    ).toEqual({});
    expect(
      storedMemoriesQuery(filters, { projectId: "docs", searchLocales: ["fr-FR"], live: false }),
    ).toEqual({
      search: "french",
      searchIn: "all",
      searchLocale: ["fr-FR"],
      source: "external_tms",
      projectId: "docs",
      linkedProject: true,
      provider: "phrase",
      syncState: "error",
      access: "view",
      hasDrafts: true,
    });
  });

  it("asks only for the workspace's own memories while a TMS is read live", () => {
    const query = storedMemoriesQuery(filters, { projectId: null, searchLocales: [], live: true });
    expect(query.source).toBe("native");
    expect(query).not.toHaveProperty("syncState");
  });
});

describe("filterLiveMemories", () => {
  const shop = {
    ...createMemoryListRow({
      name: "Shop",
      externalProviderKind: "crowdin",
      localeCoverage: ["en-US", "fr-FR"],
    }),
    externalMemoryId: "7",
  };
  const blog = {
    ...createMemoryListRow({
      name: "Blog",
      externalProviderKind: "crowdin",
      externalProjectName: "Help center",
      localeCoverage: ["en-US", "de-DE"],
    }),
    externalMemoryId: null,
  };
  const names = (filters: Partial<typeof NO_MEMORY_FILTERS>, searchLocales: string[] = []) =>
    filterLiveMemories([shop, blog], { ...NO_MEMORY_FILTERS, ...filters }, searchLocales).map(
      ({ name }) => name,
    );

  it("searches names, languages and projects like go-svc", () => {
    expect(names({ searchQuery: "shop fr" })).toEqual(["Shop"]);
    expect(names({ searchQuery: "help" })).toEqual(["Blog"]);
    expect(names({ searchQuery: "german" }, ["de-DE"])).toEqual(["Blog"]);
    expect(names({ searchQuery: "shop de" })).toEqual([]);
  });

  it("treats them as view only, without drafts", () => {
    expect(names({ accessFilter: "view" })).toEqual(["Shop", "Blog"]);
    expect(names({ accessFilter: "edit" })).toEqual([]);
    expect(names({ draftsOnly: true })).toEqual([]);
    expect(names({ providerFilter: "phrase" })).toEqual([]);
  });
});

describe("addLiveMemoriesToTotals", () => {
  it("adds units where the TMS reports them", () => {
    expect(
      addLiveMemoriesToTotals(
        { memories: { native: 2, external_tms: 0 }, units: 10, uncountedMemories: 0, projects: 3 },
        [{ segmentCount: 5 }, { segmentCount: null }, { segmentCount: 0 }],
      ),
    ).toEqual({
      memories: { native: 2, external_tms: 3 },
      units: 15,
      uncountedMemories: 1,
      projects: 3,
    });
  });
});
