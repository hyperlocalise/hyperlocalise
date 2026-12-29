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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { isErr, isOk } from "@/lib/primitives/result/results";

import { crowdinTmsProvider } from "./crowdin-provider";

const { loadProjectCredentialMock, fetchMock, searchMatchesMock } = vi.hoisted(() => ({
  searchMatchesMock: vi.fn(),
  loadProjectCredentialMock: vi.fn(),
  fetchMock: vi.fn(),
}));

const baseCredential = {
  id: "cred-1",
  encryptionAlgorithm: "aes-256-gcm",
  keyVersion: 1,
  ciphertext: "cipher",
  iv: "iv",
  authTag: "tag",
  baseUrl: "https://api.crowdin.test/api/v2",
  providerKind: "crowdin" as const,
  authMode: "api_token",
};

vi.mock("./crowdin-auth", () => ({
  crowdinAuth: {
    loadOrganizationCredential: vi.fn(),
    loadProjectCredential: (...args: unknown[]) => loadProjectCredentialMock(...args),
  },
}));

vi.mock("@/lib/providers/shared/tms-provider-content", () => ({
  resolveExternalTmsSecretMaterialForActor: vi.fn(async () => "token"),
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

describe("crowdinTmsProvider.searchConcordanceForAgent", () => {
  const input = {
    organizationId: "org-1",
    actorUserId: "user-1",
    projectId: "ext:crowdin:42",
    sourceLocale: "en-US",
    targetLocale: "de",
    expressions: ["Save"],
  };

  function answer(glossary: unknown[], memory: unknown[] = []) {
    searchMatchesMock.mockImplementation(async (search: string) => ({
      matches: search === "glossary" ? glossary : memory,
    }));
  }

  beforeEach(() => {
    loadProjectCredentialMock.mockReset();
    loadProjectCredentialMock.mockResolvedValue({
      externalProjectId: "42",
      credential: baseCredential,
    });
    searchMatchesMock.mockReset();
    answer([]);
  });

  it("returns glossary and translation-memory matches for a project", async () => {
    answer(
      [glossaryMatch(terms("en", "Save"), terms("de", "Speichern"))],
      [
        {
          externalMemoryId: "3",
          memoryName: "Product TM",
          externalSegmentId: "88",
          sourceText: "Save changes",
          targetText: "Änderungen speichern",
          matchScore: 92,
        },
      ],
    );
    const { signal } = new AbortController();

    const result = await crowdinTmsProvider.searchConcordanceForAgent({ ...input, signal });

    expect(isOk(result) && result.value).toEqual({
      crowdinProjectId: 42,
      glossaryMatches: [
        {
          glossaryId: 9,
          glossaryName: "Product glossary",
          sourceTerm: "Save",
          targetTerm: "Speichern",
          status: "preferred",
          description: null,
        },
      ],
      translationMemoryMatches: [
        {
          memoryId: 3,
          memoryName: "Product TM",
          recordId: 88,
          sourceText: "Save changes",
          targetText: "Änderungen speichern",
          matchScore: 92,
        },
      ],
    });
    for (const search of ["glossary", "memory"]) {
      expect(searchMatchesMock).toHaveBeenCalledWith(
        search,
        expect.objectContaining({
          credentialId: "cred-1",
          actorUserId: "user-1",
          externalProjectId: "42",
          sourceLanguage: "en",
          targetLanguage: "de",
        }),
        { signal },
      );
    }
  });

  it("returns not configured when the project is not linked to Crowdin", async () => {
    loadProjectCredentialMock.mockResolvedValue(null);

    const result = await crowdinTmsProvider.searchConcordanceForAgent(input);

    expect(isErr(result) && result.error.code).toBe("crowdin_not_configured");
  });

  it("rethrows abort errors instead of mapping them to API failures", async () => {
    searchMatchesMock.mockRejectedValue(
      Object.assign(new Error("aborted"), { name: "AbortError" }),
    );

    await expect(crowdinTmsProvider.searchConcordanceForAgent(input)).rejects.toMatchObject({
      name: "AbortError",
    });
  });

  it("returns empty matches for blank expressions without searching", async () => {
    const result = await crowdinTmsProvider.searchConcordanceForAgent({
      ...input,
      expressions: ["  ", "", "\t"],
    });

    expect(isOk(result) && result.value).toEqual({
      crowdinProjectId: 42,
      glossaryMatches: [],
      translationMemoryMatches: [],
    });
    expect(searchMatchesMock).not.toHaveBeenCalled();
  });

  it("trims, dedupes, and caps expressions before searching", async () => {
    const expressions = Array.from({ length: 25 }, (_, index) => ` term-${index} `);

    await crowdinTmsProvider.searchConcordanceForAgent({
      ...input,
      expressions: ["term-0", "  ", ...expressions],
    });

    expect(searchMatchesMock.mock.calls[0]?.[1].expressions).toEqual(
      Array.from({ length: 20 }, (_, index) => `term-${index}`),
    );
  });

  it("clamps glossary and translation-memory limits", async () => {
    answer([glossaryMatch(terms("en", "Save", "Store"), terms("de", "Speichern", "Lagern"))]);

    const result = await crowdinTmsProvider.searchConcordanceForAgent({
      ...input,
      glossaryLimit: 0,
      translationMemoryLimit: 100,
    });

    expect(isOk(result) && result.value.glossaryMatches).toHaveLength(1);
    expect(searchMatchesMock).toHaveBeenCalledWith(
      "memory",
      expect.objectContaining({ limit: 50 }),
      expect.anything(),
    );
  });

  it("skips glossary rows with wrong locales or empty terms", async () => {
    answer([
      glossaryMatch(terms("fr", "Save"), terms("de", "Speichern")),
      glossaryMatch(terms("en", "  "), terms("de", "Speichern")),
      glossaryMatch(terms("en", " Save "), terms("de", " Speichern ")),
    ]);

    const result = await crowdinTmsProvider.searchConcordanceForAgent(input);

    expect(isOk(result) && result.value.glossaryMatches).toEqual([
      expect.objectContaining({ sourceTerm: "Save", targetTerm: "Speichern" }),
    ]);
  });

  it("asks to reconnect when Crowdin refuses the credentials", async () => {
    searchMatchesMock.mockRejectedValue(
      new GoSvcClientError({ code: "crowdin_auth_invalid", message: "Invalid.", status: 401 }),
    );

    const result = await crowdinTmsProvider.searchConcordanceForAgent(input);

    expect(isErr(result) && result.error).toEqual({
      code: "crowdin_api_error",
      message: "Crowdin authentication failed. Reconnect Crowdin and try again.",
    });
  });
});

describe("crowdinTmsProvider.loadStyleGuideForAgent", () => {
  beforeEach(() => {
    loadProjectCredentialMock.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("returns enabled prompts that apply to the project", async () => {
    loadProjectCredentialMock.mockResolvedValue({
      externalProjectId: "42",
      credential: baseCredential,
    });
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              data: {
                id: 1,
                name: "Brand voice",
                action: "assist",
                isEnabled: true,
                enabledProjectIds: [42],
                config: {
                  companyDescription: "Acme",
                  prompt: "Use sentence case.",
                },
              },
            },
            {
              data: {
                id: 2,
                name: "Turned off",
                action: "assist",
                isEnabled: false,
                config: { prompt: "Ignore" },
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const result = await crowdinTmsProvider.loadStyleGuideForAgent({
      organizationId: "org-1",
      projectId: "ext:crowdin:42",
    });

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) {
      return;
    }
    expect(result.value.prompts).toEqual([
      {
        id: 1,
        name: "Brand voice",
        action: "assist",
        companyDescription: "Acme",
        projectDescription: null,
        audienceDescription: null,
        prompt: "Use sentence case.",
      },
    ]);
  });

  it("returns an empty prompt list when AI listing is unavailable", async () => {
    loadProjectCredentialMock.mockResolvedValue({
      externalProjectId: "42",
      credential: baseCredential,
    });
    fetchMock.mockResolvedValue(new Response("not found", { status: 404 }));

    const result = await crowdinTmsProvider.loadStyleGuideForAgent({
      organizationId: "org-1",
      projectId: "ext:crowdin:42",
    });

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) {
      return;
    }
    expect(result.value.prompts).toEqual([]);
  });

  it("rethrows abort errors instead of returning an empty prompt list", async () => {
    loadProjectCredentialMock.mockResolvedValue({
      externalProjectId: "42",
      credential: baseCredential,
    });
    const abortError = Object.assign(new Error("aborted"), { name: "AbortError" });
    fetchMock.mockRejectedValue(abortError);

    await expect(
      crowdinTmsProvider.loadStyleGuideForAgent({
        organizationId: "org-1",
        projectId: "ext:crowdin:42",
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
