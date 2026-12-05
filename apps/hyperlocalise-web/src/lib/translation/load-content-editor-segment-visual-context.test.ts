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

const {
  crowdinClientOptions,
  loadCrowdinCatVisualContextMock,
  loadLokaliseCatVisualContextMock,
  loadPhraseCatVisualContextMock,
  loadSmartlingCatVisualContextMock,
  lokaliseClientOptions,
  phraseClientOptions,
  smartlingClientOptions,
  tryLoadActiveTmsProviderContextMock,
} = vi.hoisted(() => ({
  crowdinClientOptions: [] as unknown[],
  loadCrowdinCatVisualContextMock: vi.fn(),
  loadLokaliseCatVisualContextMock: vi.fn(),
  loadPhraseCatVisualContextMock: vi.fn(),
  loadSmartlingCatVisualContextMock: vi.fn(),
  lokaliseClientOptions: [] as unknown[],
  phraseClientOptions: [] as unknown[],
  smartlingClientOptions: [] as unknown[],
  tryLoadActiveTmsProviderContextMock: vi.fn(),
}));

vi.mock("@/lib/providers/jobs/tms-provider-live", () => ({
  tryLoadActiveTmsProviderContext: (...args: unknown[]) =>
    tryLoadActiveTmsProviderContextMock(...args),
}));

vi.mock("@/lib/providers/adapters/crowdin/crowdin-api", () => ({
  CrowdinApiClient: class MockCrowdinApiClient {
    constructor(options: unknown) {
      crowdinClientOptions.push(options);
    }
  },
}));

vi.mock("@/lib/providers/adapters/lokalise/lokalise-api", () => ({
  LokaliseApiClient: class MockLokaliseApiClient {
    constructor(options: unknown) {
      lokaliseClientOptions.push(options);
    }
  },
}));

vi.mock("@/lib/providers/adapters/crowdin/crowdin-provider", () => ({
  crowdinTmsProvider: {
    loadCatVisualContext: (...args: unknown[]) => loadCrowdinCatVisualContextMock(...args),
  },
}));

vi.mock("@/lib/providers/adapters/lokalise/lokalise-provider", () => ({
  lokaliseTmsProvider: {
    loadCatVisualContext: (...args: unknown[]) => loadLokaliseCatVisualContextMock(...args),
  },
}));

vi.mock("@/lib/providers/adapters/phrase/phrase-api", () => ({
  PhraseApiClient: class MockPhraseApiClient {
    constructor(options: unknown) {
      phraseClientOptions.push(options);
    }
  },
}));

vi.mock("@/lib/providers/adapters/phrase/phrase-provider", () => ({
  phraseTmsProvider: {
    loadCatVisualContext: (...args: unknown[]) => loadPhraseCatVisualContextMock(...args),
  },
}));

vi.mock("@/lib/providers/adapters/smartling/smartling-api", () => ({
  SmartlingApiClient: class MockSmartlingApiClient {
    constructor(options: unknown) {
      smartlingClientOptions.push(options);
    }
  },
}));

vi.mock("@/lib/providers/adapters/smartling/smartling-provider", () => ({
  smartlingTmsProvider: {
    loadCatVisualContext: (...args: unknown[]) => loadSmartlingCatVisualContextMock(...args),
  },
}));

import { loadContentEditorSegmentVisualContext } from "./content-editor-core";

describe("loadContentEditorSegmentVisualContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    crowdinClientOptions.length = 0;
    lokaliseClientOptions.length = 0;
    phraseClientOptions.length = 0;
    smartlingClientOptions.length = 0;
  });

  it("returns empty visual context when no active provider credential is available", async () => {
    tryLoadActiveTmsProviderContextMock.mockResolvedValue(null);

    await expect(
      loadContentEditorSegmentVisualContext({
        organizationId: "org_1",
        providerKind: "crowdin",
        externalProjectId: "project_1",
        externalStringId: "string_1",
        actorUserId: "user_1",
      }),
    ).resolves.toEqual({ screenshots: [] });

    expect(tryLoadActiveTmsProviderContextMock).toHaveBeenCalledWith("org_1", {
      actorUserId: "user_1",
    });
    expect(loadCrowdinCatVisualContextMock).not.toHaveBeenCalled();
    expect(loadLokaliseCatVisualContextMock).not.toHaveBeenCalled();
    expect(loadPhraseCatVisualContextMock).not.toHaveBeenCalled();
  });

  it("returns empty visual context when the active credential belongs to another provider", async () => {
    tryLoadActiveTmsProviderContextMock.mockResolvedValue({
      providerKind: "lokalise",
      secretMaterial: "lokalise-token",
      credential: {
        baseUrl: "https://lokalise.example",
        region: null,
      },
    });

    await expect(
      loadContentEditorSegmentVisualContext({
        organizationId: "org_1",
        providerKind: "crowdin",
        externalProjectId: "project_1",
        externalStringId: "string_1",
      }),
    ).resolves.toEqual({ screenshots: [] });

    expect(loadCrowdinCatVisualContextMock).not.toHaveBeenCalled();
    expect(loadLokaliseCatVisualContextMock).not.toHaveBeenCalled();
    expect(loadPhraseCatVisualContextMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      providerKind: "crowdin" as const,
      secretMaterial: "crowdin-token",
      credential: { baseUrl: "https://crowdin.example", region: null },
      externalStringId: "string_1",
      loadMock: loadCrowdinCatVisualContextMock,
      clientOptions: crowdinClientOptions,
      expectedClientOptions: { token: "crowdin-token", baseUrl: "https://crowdin.example" },
    },
    {
      providerKind: "lokalise" as const,
      secretMaterial: "lokalise-token",
      credential: { baseUrl: "https://lokalise.example", region: null },
      externalStringId: "string_1",
      loadMock: loadLokaliseCatVisualContextMock,
      clientOptions: lokaliseClientOptions,
      expectedClientOptions: { token: "lokalise-token", baseUrl: "https://lokalise.example" },
    },
    {
      providerKind: "phrase" as const,
      secretMaterial: "phrase-token",
      credential: { baseUrl: "https://phrase.example", region: "us" },
      externalStringId: "string_1",
      loadMock: loadPhraseCatVisualContextMock,
      clientOptions: phraseClientOptions,
      expectedClientOptions: {
        token: "phrase-token",
        region: "us",
        baseUrl: "https://phrase.example",
      },
    },
    {
      providerKind: "smartling" as const,
      secretMaterial: "user:secret",
      credential: { baseUrl: "https://api.smartling.com/auth-api/v2", region: null },
      externalStringId: "hash-1",
      loadMock: loadSmartlingCatVisualContextMock,
      clientOptions: smartlingClientOptions,
      expectedClientOptions: {
        credentials: "user:secret",
        authBaseUrl: "https://api.smartling.com/auth-api/v2",
      },
    },
  ])(
    "dispatches $providerKind visual context with the active credential material",
    async ({
      providerKind,
      secretMaterial,
      credential,
      externalStringId,
      loadMock,
      clientOptions,
      expectedClientOptions,
    }) => {
      tryLoadActiveTmsProviderContextMock.mockResolvedValue({
        providerKind,
        secretMaterial,
        credential,
      });
      loadMock.mockResolvedValue({
        screenshots: [{ id: "screen_1", name: "Checkout", imageUrl: "https://example.com/s.png" }],
      });

      const visualContext = await loadContentEditorSegmentVisualContext({
        organizationId: "org_1",
        providerKind,
        externalProjectId: "project_1",
        externalStringId,
      });

      expect(visualContext.screenshots).toHaveLength(1);
      expect(clientOptions).toEqual([expectedClientOptions]);
      expect(loadMock).toHaveBeenCalledWith({
        client: expect.any(Object),
        externalProjectId: "project_1",
        externalStringId,
      });
    },
  );
});
