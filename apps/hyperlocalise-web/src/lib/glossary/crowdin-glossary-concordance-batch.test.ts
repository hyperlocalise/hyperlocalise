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

import type { ApiAuthContext } from "@/api/auth/workos";
import type { Glossary as GlossaryRecord } from "@/lib/database/types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

const mocks = vi.hoisted(() => ({
  searchMatches: vi.fn(),
  resolveCrowdinCredential: vi.fn(),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ tms: { searchMatches: mocks.searchMatches } }),
}));

vi.mock("./glossary-provider-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./glossary-provider-context")>()),
  resolveCrowdinCredential: (...args: unknown[]) => mocks.resolveCrowdinCredential(...args),
}));

import { searchAttachedCrowdinGlossaryConcordance } from "./crowdin-glossary";

function authContext(): ApiAuthContext {
  return {
    organization: { localOrganizationId: "org-1" },
    user: { localUserId: "user-1" },
  } as ApiAuthContext;
}

function crowdinGlossary(overrides: Partial<GlossaryRecord> = {}): GlossaryRecord {
  return {
    id: "crowdin:glossary:718785",
    organizationId: "org-1",
    createdByUserId: null,
    name: "Product terms",
    description: "",
    sourceLocale: "en",
    targetLocale: "fr",
    status: "active",
    source: "external_tms",
    externalProviderKind: "crowdin",
    externalProviderCredentialId: null,
    externalProjectId: "902807",
    externalResourceType: "glossary",
    externalGlossaryId: "718785",
    localeCoverage: [],
    termCount: 0,
    syncState: null,
    termCapabilities: {},
    externalUrl: null,
    lastSyncedAt: null,
    lastSyncErrorAt: null,
    lastSyncErrorMessage: null,
    providerMetadata: {},
    controlLevel: "org",
    teamId: null,
    defaultIncludeWordForms: true,
    defaultCaseSensitive: false,
    requiredLocales: [],
    allowProposals: true,
    icon: null,
    updatedByUserId: null,
    createdAt: new Date("2026-08-20T00:00:00Z"),
    updatedAt: new Date("2026-08-20T00:00:00Z"),
    ...overrides,
  };
}

function concept(externalGlossaryId: string, text: string, targetLanguage: string) {
  const term = {
    id: "1",
    text,
    description: null,
    status: "preferred",
    type: null,
    partOfSpeech: null,
    gender: null,
  };
  return {
    externalGlossaryId,
    glossaryName: "Crowdin name",
    externalConceptId: null,
    subject: null,
    definition: null,
    translatable: true,
    forbidden: false,
    caseSensitive: false,
    sourceTerms: [{ ...term, language: "en" }],
    targetTerms: [{ ...term, language: targetLanguage }],
  };
}

describe("searchAttachedCrowdinGlossaryConcordance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveCrowdinCredential.mockResolvedValue({
      organizationId: "org-1",
      externalProjectId: "902807",
      credential: { id: "cred-1", providerKind: "crowdin" },
      actorUserId: "user-1",
    });
    mocks.searchMatches.mockImplementation(async (_search, body: { targetLanguage: string }) => ({
      matches: [
        concept("718785", "Save", body.targetLanguage),
        concept("900001", "Cancel", body.targetLanguage),
        concept("5", "Not attached", body.targetLanguage),
      ],
    }));
  });

  it("calls project-wide concordance search once per target locale for multiple glossaries", async () => {
    const attachedGlossaries = [
      crowdinGlossary(),
      crowdinGlossary({
        id: "crowdin:glossary:900001",
        name: "UI terms",
        externalGlossaryId: "900001",
      }),
    ];

    const matches = await searchAttachedCrowdinGlossaryConcordance({
      providerContext: {
        auth: authContext(),
        glossary: attachedGlossaries[0]!,
      },
      attachedGlossaries,
      query: {
        sourceLocale: "en",
        targetLocales: ["fr", "de"],
        sourceText: "Save",
        limit: 20,
      },
    });

    expect(mocks.searchMatches).toHaveBeenCalledTimes(2);
    expect(mocks.searchMatches).toHaveBeenCalledWith(
      "glossary",
      expect.objectContaining({
        actorUserId: "user-1",
        externalProjectId: "902807",
        checkTranslatable: true,
      }),
      expect.anything(),
    );
    expect(matches).toHaveLength(4);
    expect(matches.map((match) => match.glossaryId)).toEqual(
      expect.arrayContaining([
        "crowdin:glossary:718785",
        "crowdin:glossary:900001",
        "crowdin:glossary:718785",
        "crowdin:glossary:900001",
      ]),
    );
    expect(new Set(matches.map((match) => match.targetLocale))).toEqual(new Set(["fr", "de"]));
  });

  it("keeps the other locales' matches when one locale fails", async () => {
    const found = mocks.searchMatches.getMockImplementation()!;
    mocks.searchMatches.mockImplementation(async (search, body: { targetLanguage: string }) => {
      if (body.targetLanguage === "fr") {
        throw new GoSvcClientError({ code: "tms_timeout", message: "Slow.", status: 504 });
      }
      return found(search, body);
    });
    const glossary = crowdinGlossary();

    const matches = await searchAttachedCrowdinGlossaryConcordance({
      providerContext: { auth: authContext(), glossary },
      attachedGlossaries: [glossary],
      query: { sourceLocale: "en", targetLocales: ["fr", "de"], sourceText: "Save" },
    });

    expect(matches.map((match) => [match.targetLocale, match.glossaryName])).toEqual([
      ["de", "Product terms"],
    ]);
  });
});
