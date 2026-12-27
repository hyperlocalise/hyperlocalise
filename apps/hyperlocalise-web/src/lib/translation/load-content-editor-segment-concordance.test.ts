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

const { loadCrowdinProjectCredential, loadLokaliseProjectCredential, searchLiveConcordanceMock } =
  vi.hoisted(() => ({
    loadCrowdinProjectCredential: vi.fn(),
    loadLokaliseProjectCredential: vi.fn(),
    searchLiveConcordanceMock: vi.fn(),
  }));

vi.mock("@/lib/providers/adapters/crowdin/crowdin-auth", () => ({
  crowdinAuth: { loadProjectCredential: loadCrowdinProjectCredential },
}));

vi.mock("@/lib/providers/adapters/lokalise/lokalise-auth", () => ({
  lokaliseAuth: { loadProjectCredential: loadLokaliseProjectCredential },
}));

vi.mock("@/lib/providers/capabilities/live-concordance", () => ({
  searchLiveConcordance: searchLiveConcordanceMock,
}));

import { err, ok } from "@/lib/primitives/result/results";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";
import { defaultProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { loadContentEditorSegmentConcordance } from "./content-editor-core";

describe("loadContentEditorSegmentConcordance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadCrowdinProjectCredential.mockResolvedValue({
      externalProjectId: "42",
      credential: { id: "cred_1", providerKind: "crowdin" },
    });
    loadLokaliseProjectCredential.mockResolvedValue({
      externalProjectId: "proj.123",
      credential: { id: "cred_2", providerKind: "lokalise" },
    });
    searchLiveConcordanceMock.mockResolvedValue(
      ok({ glossaryTerms: [], translationMemoryMatches: [] }),
    );
  });

  it.each([
    ["crowdin", "42", "cred_1"],
    ["lokalise", "proj.123", "cred_2"],
  ] as const)(
    "searches the %s project the actor can see",
    async (providerKind, externalProjectId, credentialId) => {
      await loadContentEditorSegmentConcordance({
        organizationId: "org_1",
        projectId: `ext:${providerKind}:${externalProjectId}`,
        providerKind,
        actorUserId: "user_1",
        sourceLocale: "en",
        targetLocale: "fr",
        sourceText: "Hello",
      });

      expect(searchLiveConcordanceMock).toHaveBeenCalledWith({
        organizationId: "org_1",
        credential: { id: credentialId, providerKind },
        actorUserId: "user_1",
        externalProjectId,
        sourceLocale: "en",
        targetLocale: "fr",
        sourceText: "Hello",
      });
    },
  );

  it("throws why the TMS could not be searched", async () => {
    const error = new TmsProviderLiveError("tms_not_connected", "Connect your TMS account.");
    searchLiveConcordanceMock.mockResolvedValue(err(error));

    await expect(
      loadContentEditorSegmentConcordance({
        organizationId: "org_1",
        projectId: "ext:crowdin:42",
        providerKind: "crowdin",
        actorUserId: "user_1",
        sourceLocale: "en",
        targetLocale: "fr",
        sourceText: "Hello",
      }),
    ).rejects.toBe(error);
  });

  it("maps provider concept matches into CAT glossaryConcepts", async () => {
    searchLiveConcordanceMock.mockResolvedValue(
      ok({
        glossaryTerms: [
          {
            id: "live:crowdin:7:11:fr",
            glossaryId: "7",
            glossaryName: "Product terms",
            sourceTerm: "workspace",
            targetTerm: "espace de travail",
            sourceLocale: "en",
            targetLocale: "fr",
            description: "match description",
            caseSensitive: false,
            rank: 1,
            matchSource: "live_provider",
            providerKind: "crowdin",
            resourceId: "7",
            externalResourceId: "7",
            externalTermId: "11",
            externalConceptId: "c1",
            termStatus: { forbidden: false, preferred: true },
            concept: {
              id: "c1",
              primaryTerm: "workspace",
              subject: "UI",
              definition: "Product workspace",
              glossaryUrl: null,
              sourceTerms: [
                {
                  id: "11",
                  locale: "en",
                  text: "workspace",
                  preferred: true,
                  forbidden: false,
                },
              ],
              targetTerms: [
                {
                  id: "12",
                  locale: "fr",
                  text: "espace de travail",
                  preferred: true,
                  forbidden: false,
                },
              ],
            },
          },
        ],
        translationMemoryMatches: [],
      }),
    );

    const result = await loadContentEditorSegmentConcordance({
      organizationId: "org_1",
      organizationSlug: "test-glossary",
      projectId: "ext:crowdin:42",
      providerKind: "crowdin",
      actorUserId: "user_1",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceText: "workspace",
    });

    expect(result.glossaryConcepts).toEqual([
      expect.objectContaining({
        id: "7:c1",
        glossaryId: "7",
        glossaryName: "Product terms",
        // The automatic icon the glossary has in the list of glossaries.
        glossaryIcon: defaultProjectIcon("crowdin:glossary:7"),
        glossaryUrl: "/org/test-glossary/glossaries/crowdin:glossary:7",
        conceptUrl: "/org/test-glossary/glossaries/crowdin:glossary:7/concepts/c1",
        primaryTerm: "workspace",
        subject: "UI",
        definition: "Product workspace",
        sourceTerms: [expect.objectContaining({ id: "11", text: "workspace", preferred: true })],
        targetTerms: [
          expect.objectContaining({ id: "12", text: "espace de travail", preferred: true }),
        ],
      }),
    ]);
  });

  it("preserves admitted concept term status in CAT glossaryConcepts", async () => {
    searchLiveConcordanceMock.mockResolvedValue(
      ok({
        glossaryTerms: [
          {
            id: "live:crowdin:7:11:fr",
            glossaryId: "7",
            glossaryName: "Product terms",
            sourceTerm: "workspace",
            targetTerm: "espace de travail",
            sourceLocale: "en",
            targetLocale: "fr",
            description: null,
            caseSensitive: false,
            rank: 1,
            matchSource: "live_provider",
            providerKind: "crowdin",
            resourceId: "7",
            externalResourceId: "7",
            externalTermId: "11",
            termStatus: { forbidden: false, preferred: false },
            concept: {
              id: "c1",
              primaryTerm: "workspace",
              sourceTerms: [
                {
                  id: "11",
                  locale: "en",
                  text: "workspace",
                  status: "preferred",
                  preferred: true,
                  forbidden: false,
                },
              ],
              targetTerms: [
                {
                  id: "12",
                  locale: "fr",
                  text: "espace de travail",
                  status: "admitted",
                  preferred: true,
                  forbidden: false,
                },
              ],
            },
          },
        ],
        translationMemoryMatches: [],
      }),
    );

    const result = await loadContentEditorSegmentConcordance({
      organizationId: "org_1",
      organizationSlug: "test-glossary",
      projectId: "ext:crowdin:42",
      providerKind: "crowdin",
      actorUserId: "user_1",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceText: "workspace",
    });

    expect(result.glossaryConcepts?.[0]?.targetTerms).toEqual([
      expect.objectContaining({
        id: "12",
        text: "espace de travail",
        status: "admitted",
        preferred: false,
        forbidden: false,
      }),
    ]);
  });

  it("sends a concept's banned target terms to the checks beside its preferred one", async () => {
    searchLiveConcordanceMock.mockResolvedValue(
      ok({
        glossaryTerms: [
          {
            id: "live:crowdin:7:21:fr",
            glossaryId: "7",
            glossaryName: "Product terms",
            sourceTerm: "checkout",
            targetTerm: "paiement",
            sourceLocale: "en",
            targetLocale: "fr",
            description: null,
            caseSensitive: false,
            rank: 1,
            matchSource: "live_provider",
            providerKind: "crowdin",
            resourceId: "7",
            externalResourceId: "7",
            externalTermId: "21",
            termStatus: { forbidden: false, preferred: true },
            concept: {
              id: "c2",
              primaryTerm: "checkout",
              sourceTerms: [{ id: "21", locale: "en", text: "checkout", forbidden: false }],
              targetTerms: [
                { id: "22", locale: "fr", text: "paiement", status: "preferred", forbidden: false },
                { id: "23", locale: "fr", text: "caisse", status: "obsolete", forbidden: true },
                { id: "24", locale: "de", text: "Kasse", status: "obsolete", forbidden: true },
              ],
            },
          },
        ],
        translationMemoryMatches: [],
      }),
    );

    const result = await loadContentEditorSegmentConcordance({
      organizationId: "org_1",
      projectId: "ext:crowdin:42",
      providerKind: "crowdin",
      actorUserId: "user_1",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceText: "Go to checkout",
    });

    expect(result.glossaryTerms).toEqual([
      expect.objectContaining({ source: "checkout", target: "paiement", forbidden: false }),
      expect.objectContaining({ source: "checkout", target: "caisse", forbidden: true }),
    ]);
  });

  it("synthesizes a concept when the provider match has no concept payload", async () => {
    searchLiveConcordanceMock.mockResolvedValue(
      ok({
        glossaryTerms: [
          {
            id: "live:crowdin:7:workspace:fr",
            glossaryId: "7",
            glossaryName: "Product terms",
            sourceTerm: "workspace",
            targetTerm: "espace",
            sourceLocale: "en",
            targetLocale: "fr",
            description: "Workspace area",
            caseSensitive: false,
            rank: 1,
            matchSource: "live_provider",
            providerKind: "crowdin",
            resourceId: "7",
            externalResourceId: "7",
            externalTermId: "11",
            termStatus: { forbidden: true, preferred: false },
          },
        ],
        translationMemoryMatches: [],
      }),
    );

    const result = await loadContentEditorSegmentConcordance({
      organizationId: "org_1",
      organizationSlug: "test-glossary",
      projectId: "ext:crowdin:42",
      providerKind: "crowdin",
      actorUserId: "user_1",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceText: "workspace",
    });

    expect(result.glossaryConcepts).toEqual([
      expect.objectContaining({
        id: "7:en:workspace",
        glossaryUrl: "/org/test-glossary/glossaries/crowdin:glossary:7",
        primaryTerm: "workspace",
        definition: "Workspace area",
        sourceTerms: [
          expect.objectContaining({
            id: "live:crowdin:7:workspace:fr:source",
            text: "workspace",
            preferred: false,
            forbidden: true,
          }),
        ],
        targetTerms: [
          expect.objectContaining({
            id: "live:crowdin:7:workspace:fr:target",
            text: "espace",
            preferred: false,
            forbidden: true,
          }),
        ],
      }),
    ]);
    expect(result.glossaryConcepts?.[0]?.conceptUrl).toBeUndefined();
  });

  it("assigns separate in-app glossary and concept urls per glossary match", async () => {
    searchLiveConcordanceMock.mockResolvedValue(
      ok({
        glossaryTerms: [
          {
            id: "match-a",
            glossaryId: "7",
            glossaryName: "Product terms",
            sourceTerm: "workspace",
            targetTerm: "espace de travail",
            sourceLocale: "en",
            targetLocale: "fr",
            description: null,
            caseSensitive: false,
            rank: 1,
            matchSource: "live_provider",
            providerKind: "crowdin",
            resourceId: "7",
            externalResourceId: "7",
            externalTermId: "11",
            externalConceptId: "42",
            termStatus: { forbidden: false, preferred: true },
            concept: {
              id: "42",
              primaryTerm: "workspace",
              glossaryUrl: null,
              sourceTerms: [
                { id: "11", locale: "en", text: "workspace", preferred: true, forbidden: false },
              ],
              targetTerms: [
                {
                  id: "12",
                  locale: "fr",
                  text: "espace de travail",
                  preferred: true,
                  forbidden: false,
                },
              ],
            },
          },
          {
            id: "match-b",
            glossaryId: "9",
            glossaryName: "Marketing terms",
            sourceTerm: "workspace",
            targetTerm: "espace",
            sourceLocale: "en",
            targetLocale: "fr",
            description: null,
            caseSensitive: false,
            rank: 1,
            matchSource: "live_provider",
            providerKind: "crowdin",
            resourceId: "9",
            externalResourceId: "9",
            externalTermId: "21",
            externalConceptId: "88",
            termStatus: { forbidden: false, preferred: true },
            concept: {
              id: "88",
              primaryTerm: "workspace",
              glossaryUrl: null,
              sourceTerms: [
                { id: "21", locale: "en", text: "workspace", preferred: true, forbidden: false },
              ],
              targetTerms: [
                { id: "22", locale: "fr", text: "espace", preferred: true, forbidden: false },
              ],
            },
          },
        ],
        translationMemoryMatches: [],
      }),
    );

    const result = await loadContentEditorSegmentConcordance({
      organizationId: "org_1",
      organizationSlug: "test-glossary",
      projectId: "ext:crowdin:42",
      providerKind: "crowdin",
      actorUserId: "user_1",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceText: "workspace",
    });

    expect(result.glossaryConcepts).toEqual([
      expect.objectContaining({
        glossaryId: "7",
        glossaryUrl: "/org/test-glossary/glossaries/crowdin:glossary:7",
        conceptUrl: "/org/test-glossary/glossaries/crowdin:glossary:7/concepts/42",
      }),
      expect.objectContaining({
        glossaryId: "9",
        glossaryUrl: "/org/test-glossary/glossaries/crowdin:glossary:9",
        conceptUrl: "/org/test-glossary/glossaries/crowdin:glossary:9/concepts/88",
      }),
    ]);
  });

  it("merges unique terms when multiple matches share a concept id", async () => {
    searchLiveConcordanceMock.mockResolvedValue(
      ok({
        glossaryTerms: [
          {
            id: "match-a",
            glossaryId: "7",
            glossaryName: "Product terms",
            sourceTerm: "workspace",
            targetTerm: "espace de travail",
            sourceLocale: "en",
            targetLocale: "fr",
            description: null,
            caseSensitive: false,
            rank: 1,
            matchSource: "live_provider",
            providerKind: "crowdin",
            resourceId: "7",
            externalResourceId: "7",
            externalTermId: "11",
            termStatus: { forbidden: false, preferred: true },
            concept: {
              id: "shared",
              primaryTerm: "workspace",
              definition: "Workspace",
              sourceTerms: [
                { id: "s1", locale: "en", text: "workspace", preferred: true, forbidden: false },
              ],
              targetTerms: [
                {
                  id: "t1",
                  locale: "fr",
                  text: "espace de travail",
                  preferred: true,
                  forbidden: false,
                },
              ],
            },
          },
          {
            id: "match-b",
            glossaryId: "7",
            glossaryName: "Product terms",
            sourceTerm: "work space",
            targetTerm: "espace",
            sourceLocale: "en",
            targetLocale: "fr",
            description: null,
            caseSensitive: false,
            rank: 0.99,
            matchSource: "live_provider",
            providerKind: "crowdin",
            resourceId: "7",
            externalResourceId: "7",
            externalTermId: "13",
            termStatus: { forbidden: true, preferred: false },
            concept: {
              id: "shared",
              primaryTerm: "workspace",
              definition: "Workspace",
              sourceTerms: [
                { id: "s1", locale: "en", text: "workspace", preferred: true, forbidden: false },
                { id: "s2", locale: "en", text: "work space", preferred: false, forbidden: true },
              ],
              targetTerms: [
                { id: "t2", locale: "fr", text: "espace", preferred: false, forbidden: true },
              ],
            },
          },
        ],
        translationMemoryMatches: [],
      }),
    );

    const result = await loadContentEditorSegmentConcordance({
      organizationId: "org_1",
      projectId: "ext:crowdin:42",
      providerKind: "crowdin",
      actorUserId: "user_1",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceText: "workspace",
    });

    expect(result.glossaryConcepts).toHaveLength(1);
    expect(result.glossaryConcepts?.[0]).toMatchObject({
      id: "7:shared",
      sourceTerms: [
        expect.objectContaining({ id: "s1", text: "workspace" }),
        expect.objectContaining({ id: "s2", text: "work space" }),
      ],
      targetTerms: [
        expect.objectContaining({ id: "t1", text: "espace de travail" }),
        expect.objectContaining({ id: "t2", text: "espace" }),
      ],
    });
  });
});
