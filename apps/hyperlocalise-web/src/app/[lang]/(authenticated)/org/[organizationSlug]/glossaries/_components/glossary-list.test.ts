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

import {
  buildProjectIdByExternalKey,
  externalProjectLookupKey,
  mapLiveTmsProviderGlossaryToListRow,
  mapGlossaryToListRow,
  providerLogoSource,
  mergeGlossaryPages,
  sortGlossaryRows,
} from "./glossary-list";
import { createGlossaryListRow } from "./glossaries.fixture";

const intl = createIntl({ locale: "en", messages: {} });

describe("glossary-list", () => {
  it("maps native and provider glossaries with project links", () => {
    const projectMap = buildProjectIdByExternalKey([
      {
        id: "project-1",
        externalProviderKind: "phrase",
        externalProjectId: "phrase-project-9",
      },
    ]);

    const native = mapGlossaryToListRow(
      {
        id: "glossary-native",
        organizationId: "org-1",
        createdByUserId: null,
        name: "Product UI",
        description: "",
        sourceLocale: "en",
        targetLocale: "de",
        status: "active",
        source: "native",
        controlLevel: "org",
        teamId: null,
        externalProviderKind: null,
        externalProjectId: null,
        externalResourceType: null,
        externalGlossaryId: null,
        localeCoverage: ["en", "de"],
        languages: [
          { locale: "en", name: "English", isSource: true },
          { locale: "de", name: "German", isSource: false },
        ],
        termCount: 120,
        syncState: null,
        termCapabilities: {},
        externalUrl: null,
        lastSyncedAt: null,
        lastSyncErrorAt: null,
        lastSyncErrorMessage: null,
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-01T00:00:00.000Z",
      },
      projectMap,
      intl,
    );

    const provider = mapGlossaryToListRow(
      {
        id: "glossary-provider",
        organizationId: "org-1",
        createdByUserId: null,
        name: "Phrase Term Base",
        description: "Marketing",
        sourceLocale: "en",
        targetLocale: "fr",
        status: "active",
        source: "external_tms",
        controlLevel: "org",
        teamId: null,
        externalProviderKind: "phrase",
        externalProjectId: "phrase-project-9",
        externalResourceType: "term_base",
        externalGlossaryId: "tb-42",
        localeCoverage: ["en", "fr", "de", "es"],
        languages: [],
        termCount: 4_200,
        syncState: "synced",
        termCapabilities: { preferredTerms: true, forbiddenTerms: true },
        externalUrl: "https://phrase.com/tb/42",
        lastSyncedAt: "2026-05-20T12:00:00.000Z",
        lastSyncErrorAt: null,
        lastSyncErrorMessage: null,
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-20T12:00:00.000Z",
      },
      projectMap,
      intl,
    );

    expect(native.resourceTypeLabel).toBe("Org");
    expect(native.localeSummary).toBe("English (en), German (de)");
    expect(native.sourceLocaleLabel).toBe("English");
    expect(native.secondaryLocaleSummary).toBe("German");
    expect(native.termCountLabel).toBe("120");
    expect(native.projectCount).toBe(0);
    expect(native.updatedBy).toBeNull();
    expect(provider.updatedBy).toBe("External TMS sync");
    expect(native.isLiveApi).toBe(false);
    expect(native.providerLogoSrc).toBe("/images/logo/logomark-dark-mode.svg");
    expect(provider.resourceTypeLabel).toBe("Term base");
    expect(provider.localeSummary).toBe("English, French, German +1");
    expect(provider.sourceLocaleLabel).toBe("English");
    expect(provider.secondaryLocaleSummary).toBe("French, German, Spanish");
    expect(provider.termCountLabel).toBe("4.2k");
    expect(provider.projectLinkId).toBe("project-1");
    expect(provider.providerLogoSrc).toBe("/images/tms/phrase.png");
    expect(externalProjectLookupKey("phrase", "phrase-project-9")).toBe("phrase:phrase-project-9");
  });

  it("labels live provider glossaries as live API", () => {
    const row = mapLiveTmsProviderGlossaryToListRow(
      {
        id: "crowdin:glossary:gl-99",
        providerKind: "crowdin",
        name: "Crowdin Glossary",
        description: null,
        sourceLocale: "en",
        targetLocale: "de",
        localeCoverage: ["en", "de"],
        termCount: 85,
        externalUrl: "https://crowdin.com/project/acme/glossary/gl-99",
        externalProjectId: "crowdin-project-1",
        projectName: "Acme",
        createdAt: "2026-08-20T00:00:00.000Z",
      },
      "crowdin",
      intl,
    );

    expect(row.isLiveApi).toBe(true);
    expect(row.projectCount).toBeNull();
    expect(row.externalProjectName).toBe("Acme");
    expect(row.providerLogoSrc).toBe("/images/tms/crowdin.png");
    expect(row.detailId).toBe("crowdin:glossary:gl-99");
    expect(row.externalUrl).toBeNull();
  });

  it("clears Crowdin glossary external URLs from synced glossary rows", () => {
    const row = mapGlossaryToListRow(
      {
        id: "glossary-crowdin",
        organizationId: "org-1",
        createdByUserId: null,
        name: "Crowdin Glossary",
        description: "",
        sourceLocale: "en",
        targetLocale: "de",
        status: "active",
        source: "external_tms",
        controlLevel: "org",
        teamId: null,
        externalProviderKind: "crowdin",
        externalProjectId: "crowdin-project-1",
        externalResourceType: "glossary",
        externalGlossaryId: "gl-99",
        localeCoverage: ["en", "de"],
        languages: [],
        termCount: 85,
        syncState: "synced",
        termCapabilities: {},
        externalUrl: "https://crowdin.com/glossary/gl-99",
        lastSyncedAt: null,
        lastSyncErrorAt: null,
        lastSyncErrorMessage: null,
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-01T00:00:00.000Z",
      },
      new Map(),
      intl,
    );

    expect(row.externalUrl).toBeNull();
  });

  it("labels team-controlled native glossaries with the team name when available", () => {
    const row = mapGlossaryToListRow(
      {
        id: "glossary-team",
        organizationId: "org-1",
        createdByUserId: null,
        name: "Team terms",
        description: "",
        sourceLocale: "en",
        targetLocale: null,
        status: "active",
        source: "native",
        controlLevel: "team",
        teamId: "team-product-1",
        teamName: "Product",
        externalProviderKind: null,
        externalProjectId: null,
        externalResourceType: null,
        externalGlossaryId: null,
        localeCoverage: ["en"],
        languages: [{ locale: "en", name: "English", isSource: true }],
        termCount: 3,
        syncState: null,
        termCapabilities: {},
        externalUrl: null,
        lastSyncedAt: null,
        lastSyncErrorAt: null,
        lastSyncErrorMessage: null,
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-01T00:00:00.000Z",
      },
      new Map(),
      intl,
    );

    expect(row.resourceTypeLabel).toBe("Product");
    expect(row.controlLevel).toBe("team");
  });

  it("falls back to Team when a team glossary has no team name", () => {
    const row = mapGlossaryToListRow(
      {
        id: "glossary-team",
        organizationId: "org-1",
        createdByUserId: null,
        name: "Team terms",
        description: "",
        sourceLocale: "en",
        targetLocale: null,
        status: "active",
        source: "native",
        controlLevel: "team",
        teamId: "team-product-1",
        teamName: null,
        externalProviderKind: null,
        externalProjectId: null,
        externalResourceType: null,
        externalGlossaryId: null,
        localeCoverage: ["en"],
        languages: [{ locale: "en", name: "English", isSource: true }],
        termCount: 3,
        syncState: null,
        termCapabilities: {},
        externalUrl: null,
        lastSyncedAt: null,
        lastSyncErrorAt: null,
        lastSyncErrorMessage: null,
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-01T00:00:00.000Z",
      },
      new Map(),
      intl,
    );

    expect(row.resourceTypeLabel).toBe("Team");
  });

  it("falls back when an external provider has no known logo", () => {
    expect(providerLogoSource("unknown-provider")).toBeNull();
  });

  it("merges Workspace and TMS glossaries in one order, with unknown times last", () => {
    const row = (name: string, updatedAtIso: string | null) =>
      createGlossaryListRow({ id: name, name, updatedAtIso });
    const rows = [
      row("Live", null),
      row("Old", "2026-01-01T00:00:00Z"),
      row("New", "2026-02-01T00:00:00Z"),
    ];
    const names = (sort: Parameters<typeof sortGlossaryRows>[1]) =>
      sortGlossaryRows(rows, sort).map(({ name }) => name);

    expect(names("updated_desc")).toEqual(["New", "Old", "Live"]);
    expect(names("updated_asc")).toEqual(["Old", "New", "Live"]);
    expect(names("name_asc")).toEqual(["Live", "New", "Old"]);
  });

  it("only adds rows to the end as more pages load", () => {
    const row = (name: string) => createGlossaryListRow({ id: name, name });
    const lists = [
      ["Ads", "Brand", "Checkout", "Zones"].map(row),
      ["Apps", "Menu", "Pricing"].map(row),
    ];
    const loaded = [1, 1];
    let shown: string[] = [];
    for (let step = 0; step < 10; step += 1) {
      const { rows, nextList } = mergeGlossaryPages(
        lists.map((rows, index) => ({
          rows: rows.slice(0, loaded[index]),
          hasMore: loaded[index]! < rows.length,
        })),
        "name_asc",
      );
      const names = rows.map(({ name }) => name);
      expect(names.slice(0, shown.length)).toEqual(shown);
      shown = names;
      if (nextList === null) break;
      loaded[nextList]! += 1;
    }
    expect(shown).toEqual(["Ads", "Apps", "Brand", "Checkout", "Menu", "Pricing", "Zones"]);
  });

  it("holds back equal rows of a later list", () => {
    const [first, second] = ["a", "b"].map((id) => createGlossaryListRow({ id, name: "Terms" }));
    const lists = [
      { rows: [first!], hasMore: true },
      { rows: [second!], hasMore: false },
    ];
    expect(mergeGlossaryPages(lists, "name_asc")).toEqual({ rows: [first], nextList: 0 });
  });

  it("shows the loaded rows when filters leave nothing of a page", () => {
    const rows = [createGlossaryListRow({ id: "a", name: "Ads" })];
    expect(
      mergeGlossaryPages(
        [
          { rows, hasMore: false },
          { rows: [], hasMore: true },
        ],
        "name_asc",
      ),
    ).toEqual({ rows, nextList: 1 });
  });
});
