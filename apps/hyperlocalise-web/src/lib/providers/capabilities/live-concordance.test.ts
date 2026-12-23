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

import { searchLiveConcordance } from "./live-concordance";

const { searchMatches } = vi.hoisted(() => ({ searchMatches: vi.fn() }));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ tms: { searchMatches } }),
}));

const term = { description: null, status: null, type: null, partOfSpeech: null, gender: null };
const glossaryMatch = {
  externalGlossaryId: "7",
  glossaryName: "Product terms",
  externalConceptId: null,
  subject: null,
  definition: null,
  translatable: true,
  forbidden: false,
  caseSensitive: false,
  sourceTerms: [{ ...term, id: "11", language: "en", text: "workspace" }],
  targetTerms: [{ ...term, id: "12", language: "fr", text: "espace" }],
};
const memoryMatch = {
  externalMemoryId: "3",
  memoryName: "Website TM",
  externalSegmentId: "99",
  sourceText: "Your workspace",
  targetText: "Votre espace",
  matchScore: 92,
};

function answer(glossary: unknown[], memory: unknown[]) {
  searchMatches.mockImplementation(async (search: string) => ({
    matches: search === "glossary" ? glossary : memory,
  }));
}

function search(providerKind: "crowdin" | "lokalise") {
  return searchLiveConcordance({
    organizationId: "org_1",
    credential: { id: "cred_1", providerKind },
    actorUserId: "user_1",
    externalProjectId: "42",
    sourceLocale: "en-US",
    targetLocale: "fr-FR",
    sourceText: "workspace",
  });
}

describe("searchLiveConcordance", () => {
  beforeEach(() => {
    searchMatches.mockReset();
  });

  it("looks a text up in a Crowdin project, by Crowdin language ids", async () => {
    answer([{ ...glossaryMatch, targetTerms: [] }, glossaryMatch], [memoryMatch]);

    const result = await search("crowdin");

    const connection = {
      organizationId: "org_1",
      providerKind: "crowdin",
      credentialId: "cred_1",
      actorUserId: "user_1",
      externalProjectId: "42",
      expressions: ["workspace"],
      sourceLanguage: "en",
      targetLanguage: "fr",
    };
    expect(searchMatches.mock.calls.map(([kind, body]) => [kind, body])).toEqual([
      ["glossary", { ...connection, checkTranslatable: true }],
      ["memory", { ...connection, limit: 10 }],
    ]);
    if (!isOk(result)) throw result.error;
    expect(result.value.glossaryTerms.map((match) => match.targetTerm)).toEqual(["espace", ""]);
    expect(result.value.translationMemoryMatches).toEqual([
      expect.objectContaining({
        memoryId: "3",
        memoryName: "Website TM",
        externalSegmentId: "99",
        targetText: "Votre espace",
        matchScore: 92,
        providerKind: "crowdin",
      }),
    ]);
  });

  it("maps the terms of a Lokalise project", async () => {
    const [source] = glossaryMatch.sourceTerms;
    answer(
      [
        {
          ...glossaryMatch,
          externalGlossaryId: "42:glossary",
          forbidden: true,
          caseSensitive: true,
          sourceTerms: [{ ...source, description: "A place" }],
        },
      ],
      [],
    );

    const result = await search("lokalise");

    expect(searchMatches.mock.calls[0]?.[1]).toMatchObject({
      sourceLanguage: "en-US",
      targetLanguage: "fr-FR",
    });
    if (!isOk(result)) throw result.error;
    expect(result.value.glossaryTerms).toEqual([
      expect.objectContaining({
        sourceTerm: "workspace",
        targetTerm: "espace",
        description: "A place",
        caseSensitive: true,
        termStatus: { forbidden: true, preferred: false },
        glossaryId: "42:glossary",
        externalTermId: "11",
        providerKind: "lokalise",
      }),
    ]);
  });

  it("returns why the TMS could not be searched", async () => {
    searchMatches.mockRejectedValue(
      new GoSvcClientError({ code: "crowdin_auth_invalid", message: "Invalid.", status: 401 }),
    );

    const result = await search("crowdin");

    expect(isErr(result) && result.error.code).toBe("crowdin_auth_invalid");
  });
});
