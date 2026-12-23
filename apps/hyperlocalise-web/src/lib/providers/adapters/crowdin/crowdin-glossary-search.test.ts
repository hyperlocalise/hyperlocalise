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

import { isErr, isOk } from "@/lib/primitives/result/results";

import { crowdinTmsProvider } from "./crowdin-provider";

const { loadOrganizationCredentialMock, loadProjectCredentialMock, searchMatchesMock } = vi.hoisted(
  () => ({
    loadOrganizationCredentialMock: vi.fn(),
    loadProjectCredentialMock: vi.fn(),
    searchMatchesMock: vi.fn(),
  }),
);

const credential = { id: "cred-1", providerKind: "crowdin" as const };

vi.mock("./crowdin-auth", () => ({
  crowdinAuth: {
    loadOrganizationCredential: (...args: unknown[]) => loadOrganizationCredentialMock(...args),
    loadProjectCredential: (...args: unknown[]) => loadProjectCredentialMock(...args),
  },
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ tms: { searchMatches: searchMatchesMock } }),
}));

function terms(language: string, ...texts: string[]) {
  return texts.map((text, index) => ({
    id: String(index + 1),
    language,
    text,
    description: null as string | null,
    status: "preferred",
    type: null,
    partOfSpeech: null,
    gender: null,
  }));
}

function glossaryMatch(
  sourceTerms: ReturnType<typeof terms>,
  targetTerms: ReturnType<typeof terms>,
) {
  return { externalGlossaryId: "9", glossaryName: "Product glossary", sourceTerms, targetTerms };
}

describe("crowdinTmsProvider.searchGlossaryForAgent", () => {
  const input = {
    organizationId: "org-1",
    actorUserId: "user-1",
    sourceLocale: "en-US",
    targetLocale: "vi-VN",
    expressions: [" Talk to Heidi ", ""],
  };

  beforeEach(() => {
    loadOrganizationCredentialMock.mockReset();
    loadOrganizationCredentialMock.mockResolvedValue(credential);
    loadProjectCredentialMock.mockReset();
    loadProjectCredentialMock.mockResolvedValue({ externalProjectId: "42", credential });
    searchMatchesMock.mockReset();
    searchMatchesMock.mockResolvedValue({ matches: [] });
  });

  it("searches every glossary of the account when no project is given", async () => {
    searchMatchesMock.mockResolvedValue({
      matches: [glossaryMatch(terms("en", "Talk to Heidi"), terms("vi", "Nói chuyện với Heidi"))],
    });

    const result = await crowdinTmsProvider.searchGlossaryForAgent(input);

    expect(isOk(result) && result.value).toMatchObject({
      scope: "organization",
      crowdinProjectId: null,
      matches: [{ targetTerm: "Nói chuyện với Heidi" }],
    });
    const body = searchMatchesMock.mock.calls[0]?.[1];
    expect(body).toMatchObject({
      sourceLanguage: "en",
      targetLanguage: "vi",
      expressions: ["Talk to Heidi"],
    });
    expect(body.externalProjectId).toBeUndefined();
  });

  it("preserves every same-locale target term and its status", async () => {
    const [preferred, forbidden] = terms("vi", "Trang chủ", "Nhà");
    searchMatchesMock.mockResolvedValue({
      matches: [
        glossaryMatch(terms("en", "Home"), [
          { ...preferred!, description: " Use this term " },
          { ...forbidden!, status: "forbidden" },
          ...terms("fr", "Accueil"),
        ]),
      ],
    });

    const result = await crowdinTmsProvider.searchGlossaryForAgent(input);

    const match = { glossaryId: 9, glossaryName: "Product glossary", sourceTerm: "Home" };
    expect(isOk(result) && result.value.matches).toEqual([
      { ...match, targetTerm: "Trang chủ", status: "preferred", description: "Use this term" },
      { ...match, targetTerm: "Nhà", status: "forbidden", description: null },
    ]);
  });

  it("searches a project's glossaries when a linked project is given", async () => {
    const result = await crowdinTmsProvider.searchGlossaryForAgent({
      ...input,
      projectId: "project-1",
    });

    expect(isOk(result) && result.value).toMatchObject({ scope: "project", crowdinProjectId: 42 });
    expect(searchMatchesMock.mock.calls[0]?.[1]).toMatchObject({ externalProjectId: "42" });
  });

  it("returns not configured when Crowdin credentials are missing", async () => {
    loadOrganizationCredentialMock.mockResolvedValue(null);

    const result = await crowdinTmsProvider.searchGlossaryForAgent(input);

    expect(isErr(result) && result.error.code).toBe("crowdin_not_configured");
  });
});
