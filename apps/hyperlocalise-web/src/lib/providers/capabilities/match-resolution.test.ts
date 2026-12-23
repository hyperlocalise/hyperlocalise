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
import type { ProviderMemorySearchInput } from "@/lib/providers/contracts/translation-memory-matcher";

import { searchProviderMemory } from "./match-resolution";

const { searchMatches } = vi.hoisted(() => ({ searchMatches: vi.fn() }));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ tms: { searchMatches } }),
}));

function input(
  providerKind: ProviderMemorySearchInput["credential"]["providerKind"],
  overrides: Partial<ProviderMemorySearchInput> = {},
): ProviderMemorySearchInput {
  return {
    organizationId: "org_1",
    credential: { id: "cred_1", providerKind },
    externalProjectId: "project",
    memory: { id: "memory_1", name: "Attached TM", externalMemoryId: "tm" },
    sourceLocale: "en",
    targetLocale: "fr",
    sourceText: "Hello",
    limit: 200,
    ...overrides,
  };
}

describe("searchProviderMemory", () => {
  beforeEach(() => {
    searchMatches.mockReset();
    searchMatches.mockResolvedValue({
      matches: [
        {
          externalMemoryId: "tm",
          memoryName: "",
          externalSegmentId: "s1",
          sourceText: "Hello",
          targetText: "Bonjour",
          matchScore: 100,
        },
      ],
    });
  });

  it("returns the matches under the attached memory's name", async () => {
    await expect(searchProviderMemory(input("smartling"))).resolves.toEqual([
      expect.objectContaining({
        memoryId: "memory_1",
        memoryName: "Attached TM",
        externalResourceId: "tm",
        externalSegmentId: "s1",
        matchScore: 100,
        matchSource: "live_provider",
      }),
    ]);
    expect(searchMatches).toHaveBeenCalledWith(
      "memory",
      expect.objectContaining({ externalMemoryId: "tm", externalProjectId: "project", limit: 50 }),
      expect.anything(),
    );
  });

  it("searches a Phrase job in its Phrase TMS project", async () => {
    await searchProviderMemory(
      input("phrase", {
        externalJobUid: "job",
        providerMetadata: { tmsProjectUid: "tms", stringsProjectId: "project" },
      }),
    );
    expect(searchMatches).toHaveBeenCalledWith(
      "memory",
      expect.objectContaining({ externalProjectId: "tms", externalJobId: "job" }),
      expect.anything(),
    );
  });

  it.each([
    ["a Phrase search without a job", input("phrase")],
    [
      "a Phrase Strings project",
      input("phrase", {
        externalJobUid: "job",
        providerMetadata: { stringsProjectId: "project" },
      }),
    ],
    [
      "a memory the TMS doesn't know",
      input("lokalise", { memory: { id: "m", name: "M", externalMemoryId: null } }),
    ],
  ])("asks nothing for %s", async (_name, query) => {
    await expect(searchProviderMemory(query)).resolves.toEqual([]);
    expect(searchMatches).not.toHaveBeenCalled();
  });

  it("finds nothing when the TMS refuses", async () => {
    searchMatches.mockRejectedValue(
      new GoSvcClientError({ code: "tms_provider_unavailable", message: "Down.", status: 503 }),
    );
    await expect(searchProviderMemory(input("crowdin"))).resolves.toEqual([]);
  });
});
