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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { NormalizedGlossaryMatch } from "@/lib/providers/contracts/glossary-match";

const mocks = vi.hoisted(() => ({
  createGlossary: vi.fn(),
  searchAttachedCrowdinGlossaryConcordance: vi.fn(),
  selectGlossaries: vi.fn(),
  selectAttachedGlossaries: vi.fn(),
}));

vi.mock("@/lib/glossary/glossary-provider", () => ({
  createGlossary: (...args: unknown[]) => mocks.createGlossary(...args),
}));

vi.mock("@/lib/glossary/crowdin-glossary", () => ({
  searchAttachedCrowdinGlossaryConcordance: (...args: unknown[]) =>
    mocks.searchAttachedCrowdinGlossaryConcordance(...args),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    select: (selection?: unknown) => {
      if (selection && typeof selection === "object" && "glossary" in selection) {
        return {
          from: () => ({
            innerJoin: () => ({
              innerJoin: () => ({
                where: () => mocks.selectAttachedGlossaries(),
              }),
            }),
          }),
        };
      }

      return {
        from: () => ({
          where: () => mocks.selectGlossaries(),
        }),
      };
    },
  },
  schema: {
    glossaries: {
      id: "id",
      status: "status",
      source: "source",
      externalProviderKind: "external_provider_kind",
      externalGlossaryId: "external_glossary_id",
      termCapabilities: "term_capabilities",
    },
    projectGlossaries: {
      projectId: "project_id",
      glossaryId: "glossary_id",
      organizationId: "organization_id",
    },
    projects: {
      id: "id",
      source: "source",
      organizationId: "organization_id",
    },
  },
}));

import { pickForbiddenTargetTerms, searchGlossaryConcordance } from "./glossary-concordance";

function nativeMatch(glossaryId: string): NormalizedGlossaryMatch {
  return {
    id: `${glossaryId}:match`,
    glossaryId,
    glossaryName: "Native glossary",
    sourceTerm: "Save",
    targetTerm: "Enregistrer",
    sourceLocale: "en",
    targetLocale: "fr",
    description: null,
    caseSensitive: false,
    rank: 1,
    matchSource: "synced_database",
    providerKind: null,
    resourceId: glossaryId,
    externalResourceId: null,
    externalTermId: null,
    termStatus: { forbidden: false, preferred: true },
  };
}

describe("searchGlossaryConcordance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.searchAttachedCrowdinGlossaryConcordance.mockResolvedValue([]);
    mocks.selectGlossaries.mockResolvedValue([
      {
        id: "native-good",
        name: "Good glossary",
        source: "native",
        status: "active",
        termCapabilities: {},
      },
      {
        id: "native-bad",
        name: "Bad glossary",
        source: "native",
        status: "active",
        termCapabilities: {},
      },
    ]);
    mocks.createGlossary.mockImplementation(({ glossary }: { glossary: { id: string } }) => ({
      searchConcordance:
        glossary.id === "native-bad"
          ? vi.fn().mockRejectedValue(new Error("provider_credential_not_found"))
          : vi.fn().mockResolvedValue([nativeMatch(glossary.id)]),
    }));
  });

  it("returns matches from healthy native glossaries when another adapter rejects asynchronously", async () => {
    const matches = await searchGlossaryConcordance({
      organizationId: "org-1",
      glossaryIds: ["native-good", "native-bad"],
      actorUserId: "user-1",
      sourceLocale: "en",
      targetLocales: ["fr"],
      sourceText: "Save",
    });

    expect(matches).toEqual([nativeMatch("native-good")]);
    expect(mocks.createGlossary).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "user-1",
        glossary: expect.objectContaining({ id: "native-good" }),
      }),
    );
  });

  describe("with two native glossaries at different priorities", () => {
    const attach = (id: string, priority: number) => ({
      glossary: { id, name: id, source: "native", status: "active", termCapabilities: {} },
      priority,
      projectSource: "native",
    });
    const search = async (matches: Record<string, Partial<NormalizedGlossaryMatch>>) => {
      mocks.createGlossary.mockImplementation(({ glossary }: { glossary: { id: string } }) => ({
        searchConcordance: vi
          .fn()
          .mockResolvedValue(
            matches[glossary.id] ? [{ ...nativeMatch(glossary.id), ...matches[glossary.id] }] : [],
          ),
      }));
      const found = await searchGlossaryConcordance({
        organizationId: "org-1",
        projectId: "project-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        sourceText: "Save",
      });
      return found.map((match) => match.glossaryId);
    };

    beforeEach(() => {
      mocks.selectAttachedGlossaries.mockResolvedValue([attach("lower", 1), attach("higher", 0)]);
    });

    it("lets the higher one win for a term both hold, in any case", async () => {
      expect(await search({ higher: { sourceTerm: "SAVE" }, lower: {} })).toEqual(["higher"]);
    });

    it("keeps the lower one where the higher one does not match or has no translation", async () => {
      expect(await search({ lower: {} })).toEqual(["lower"]);
      expect(await search({ higher: { targetTerm: "" }, lower: {} })).toEqual(["higher", "lower"]);
    });

    it("keeps both for different terms and for the same priority", async () => {
      expect(await search({ higher: { sourceTerm: "Save as" }, lower: {} })).toEqual([
        "higher",
        "lower",
      ]);
      mocks.selectAttachedGlossaries.mockResolvedValue([attach("lower", 0), attach("higher", 0)]);
      expect((await search({ higher: {}, lower: {} })).toSorted()).toEqual(["higher", "lower"]);
    });
  });

  it("batches attached Crowdin glossaries into one concordance search", async () => {
    mocks.selectAttachedGlossaries.mockResolvedValue([
      {
        glossary: {
          id: "crowdin:glossary:718785",
          name: "Product terms",
          source: "external_tms",
          externalProviderKind: "crowdin",
          externalProviderCredentialId: "cred-1",
          externalProjectId: "902807",
          externalGlossaryId: "718785",
          status: "active",
          termCapabilities: {},
        },
        projectSource: "external_tms",
      },
      {
        glossary: {
          id: "crowdin:glossary:900001",
          name: "UI terms",
          source: "external_tms",
          externalProviderKind: "crowdin",
          externalProviderCredentialId: "cred-1",
          externalProjectId: "902807",
          externalGlossaryId: "900001",
          status: "active",
          termCapabilities: {},
        },
        projectSource: "external_tms",
      },
    ]);
    mocks.searchAttachedCrowdinGlossaryConcordance.mockResolvedValue([
      nativeMatch("crowdin:glossary:718785"),
      nativeMatch("crowdin:glossary:900001"),
    ]);

    const matches = await searchGlossaryConcordance({
      organizationId: "org-1",
      projectId: "ext:crowdin:902807",
      actorUserId: "user-1",
      sourceLocale: "en",
      targetLocales: ["fr"],
      sourceText: "Save",
    });

    expect(mocks.createGlossary).not.toHaveBeenCalled();
    expect(mocks.searchAttachedCrowdinGlossaryConcordance).toHaveBeenCalledTimes(1);
    expect(mocks.searchAttachedCrowdinGlossaryConcordance).toHaveBeenCalledWith(
      expect.objectContaining({
        providerContext: expect.objectContaining({
          actorUserId: "user-1",
        }),
        attachedGlossaries: [
          expect.objectContaining({ id: "crowdin:glossary:718785" }),
          expect.objectContaining({ id: "crowdin:glossary:900001" }),
        ],
      }),
    );
    expect(matches).toHaveLength(2);
  });

  it("partitions Crowdin concordance searches by credential and project", async () => {
    mocks.selectAttachedGlossaries.mockResolvedValue([
      {
        glossary: {
          id: "crowdin:glossary:718785",
          name: "Product terms",
          source: "external_tms",
          externalProviderKind: "crowdin",
          externalProviderCredentialId: "cred-1",
          externalProjectId: "902807",
          externalGlossaryId: "718785",
          status: "active",
          termCapabilities: {},
        },
        projectSource: "external_tms",
      },
      {
        glossary: {
          id: "crowdin:glossary:900001",
          name: "UI terms",
          source: "external_tms",
          externalProviderKind: "crowdin",
          externalProviderCredentialId: "cred-2",
          externalProjectId: "111111",
          externalGlossaryId: "900001",
          status: "active",
          termCapabilities: {},
        },
        projectSource: "external_tms",
      },
    ]);
    mocks.searchAttachedCrowdinGlossaryConcordance.mockImplementation(
      async (input: { attachedGlossaries: Array<{ id: string }> }) =>
        input.attachedGlossaries.map((glossary) => nativeMatch(glossary.id)),
    );

    const matches = await searchGlossaryConcordance({
      organizationId: "org-1",
      projectId: "ext:crowdin:902807",
      actorUserId: "user-1",
      sourceLocale: "en",
      targetLocales: ["fr"],
      sourceText: "Save",
    });

    expect(mocks.searchAttachedCrowdinGlossaryConcordance).toHaveBeenCalledTimes(2);
    const batchedIds = mocks.searchAttachedCrowdinGlossaryConcordance.mock.calls.map((call) => {
      const input = call[0] as { attachedGlossaries: Array<{ id: string }> };
      return input.attachedGlossaries.map((glossary) => glossary.id);
    });
    expect(batchedIds).toEqual(
      expect.arrayContaining([["crowdin:glossary:718785"], ["crowdin:glossary:900001"]]),
    );
    expect(matches.map((match) => match.glossaryId)).toEqual(
      expect.arrayContaining(["crowdin:glossary:718785", "crowdin:glossary:900001"]),
    );
  });

  it("keeps Crowdin matches from healthy provider groups when another group fails", async () => {
    mocks.selectAttachedGlossaries.mockResolvedValue([
      {
        glossary: {
          id: "crowdin:glossary:718785",
          name: "Product terms",
          source: "external_tms",
          externalProviderKind: "crowdin",
          externalProviderCredentialId: "cred-1",
          externalProjectId: "902807",
          externalGlossaryId: "718785",
          status: "active",
          termCapabilities: {},
        },
        projectSource: "external_tms",
      },
      {
        glossary: {
          id: "crowdin:glossary:900001",
          name: "UI terms",
          source: "external_tms",
          externalProviderKind: "crowdin",
          externalProviderCredentialId: "cred-2",
          externalProjectId: "111111",
          externalGlossaryId: "900001",
          status: "active",
          termCapabilities: {},
        },
        projectSource: "external_tms",
      },
    ]);
    mocks.searchAttachedCrowdinGlossaryConcordance.mockImplementation(
      async (input: { attachedGlossaries: Array<{ id: string; externalProjectId?: string }> }) => {
        if (input.attachedGlossaries[0]?.externalProjectId === "111111") {
          throw new Error("crowdin_user_connection_required");
        }
        return input.attachedGlossaries.map((glossary) => nativeMatch(glossary.id));
      },
    );

    const matches = await searchGlossaryConcordance({
      organizationId: "org-1",
      projectId: "ext:crowdin:902807",
      actorUserId: "user-1",
      sourceLocale: "en",
      targetLocales: ["fr"],
      sourceText: "Save",
    });

    expect(matches).toEqual([nativeMatch("crowdin:glossary:718785")]);
  });
});

describe("pickForbiddenTargetTerms", () => {
  const row = (id: string, conceptId: string, locale: string, term: string) => ({
    id,
    conceptId,
    glossaryId: "glossary_1",
    locale,
    term,
  });

  it("picks the locale for each concept, so one concept's regional term hides no other ban", () => {
    const picked = pickForbiddenTargetTerms(
      [
        row("a-region", "a", "fr-FR", "chariot"),
        row("a-language", "a", "fr", "caddie"),
        row("b-language", "b", "fr", "caisse"),
        row("c-region", "c", "fr_fr", "bagnole"),
      ],
      "fr-FR",
    );
    expect(picked.map((term) => term.id)).toEqual(["a-region", "b-language", "c-region"]);
  });

  it("drops empty terms and keeps to the limit", () => {
    const picked = pickForbiddenTargetTerms(
      [row("a", "a", "fr", "  "), row("b", "b", "fr", "un"), row("c", "c", "fr", "deux")],
      "fr-FR",
      1,
    );
    expect(picked).toEqual([{ id: "b", conceptId: "b", glossaryId: "glossary_1", term: "un" }]);
  });
});
