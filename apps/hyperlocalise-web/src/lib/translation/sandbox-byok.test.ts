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

const { loadLatestOrganizationProviderCredentialMock, selectMock } = vi.hoisted(() => ({
  loadLatestOrganizationProviderCredentialMock: vi.fn(),
  selectMock: vi.fn(),
}));

vi.mock("@/lib/providers/organization-language-model", () => ({
  loadLatestOrganizationProviderCredential: loadLatestOrganizationProviderCredentialMock,
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    select: (...args: unknown[]) => selectMock(...args),
  },
  schema: {
    jobs: {
      id: "jobs.id",
      organizationId: "jobs.organization_id",
    },
  },
}));

const cliRunsLara = vi.hoisted(() => vi.fn(() => false));
vi.mock("./sandbox-cli-version", () => ({ sandboxCliRunsLara: cliRunsLara }));
const loadMachineTranslationKey = vi.hoisted(() => vi.fn());
vi.mock("@/lib/providers/credentials/organization-machine-translation-keys", () => ({
  loadMachineTranslationKey,
}));

const storedPreferences = vi.hoisted(() => vi.fn());
vi.mock("@/lib/providers/model-preferences", () => ({ storedPreferences }));

import { initialPreferences } from "@/lib/providers/shared/model-preferences";
import { loadSandboxByokCredential, loadSandboxByokCredentialForJob } from "./sandbox-byok";

describe("loadSandboxByokCredential", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the organization credential when BYOK is configured", async () => {
    loadLatestOrganizationProviderCredentialMock.mockResolvedValueOnce({
      ok: true,
      credential: {
        provider: "anthropic",
        apiKey: "sk-ant-org",
        model: "claude-sonnet-4-6",
      },
    });

    await expect(loadSandboxByokCredential("org_123")).resolves.toEqual({
      provider: "anthropic",
      apiKey: "sk-ant-org",
      model: "claude-sonnet-4-6",
    });
  });

  it("returns null when the organization has no stored credential", async () => {
    loadLatestOrganizationProviderCredentialMock.mockResolvedValueOnce({
      ok: true,
      credential: null,
    });

    await expect(loadSandboxByokCredential("org_123")).resolves.toBeNull();
  });

  it("throws when the stored credential is invalid", async () => {
    loadLatestOrganizationProviderCredentialMock.mockResolvedValueOnce({
      ok: false,
      code: "provider_credential_invalid",
      message: "organization provider credential is incomplete",
    });

    await expect(loadSandboxByokCredential("org_123")).rejects.toThrow(
      "organization provider credential is incomplete",
    );
  });
});

describe("a translation set to Lara", () => {
  it("runs on Lara, pinned or by default, once the sandbox CLI can", async () => {
    cliRunsLara.mockReturnValue(true);
    const lara = { managed: true, provider: "lara", engineId: "lara" };
    await expect(
      loadSandboxByokCredential("org_123", { source: "managed", provider: "lara", id: "lara" }),
    ).resolves.toEqual(lara);
    loadLatestOrganizationProviderCredentialMock.mockResolvedValueOnce({
      ok: false,
      code: "machine_translation_not_supported",
      message: "any wording",
      engine: { source: "managed", provider: "lara", id: "lara-think-low" },
    });
    await expect(loadSandboxByokCredential("org_123")).resolves.toEqual({
      ...lara,
      engineId: "lara-think-low",
    });
    cliRunsLara.mockReturnValue(false);
  });

  it("is refused instead of running on an LLM", async () => {
    loadLatestOrganizationProviderCredentialMock.mockReset();
    await expect(
      loadSandboxByokCredential("org_123", { source: "managed", provider: "lara", id: "lara" }),
    ).rejects.toThrow("machine_translation_not_supported");
    expect(loadLatestOrganizationProviderCredentialMock).not.toHaveBeenCalled();

    loadLatestOrganizationProviderCredentialMock.mockResolvedValueOnce({
      ok: false,
      code: "machine_translation_not_supported",
      message: "any wording",
      engine: { source: "managed", provider: "lara", id: "lara" },
    });
    await expect(loadSandboxByokCredential("org_123")).rejects.toThrow(
      "machine_translation_not_supported",
    );
  });
});

describe("a translation set to DeepL or Google Translate", () => {
  const deepl = { source: "byok", provider: "deepl", id: "deepl" } as const;

  it("runs on the workspace's key, pinned or by default", async () => {
    loadMachineTranslationKey.mockResolvedValue("key:fx");
    const credential = { managed: false, provider: "deepl", apiKey: "key:fx" };
    await expect(loadSandboxByokCredential("org_123", deepl)).resolves.toEqual(credential);
    expect(loadMachineTranslationKey).toHaveBeenLastCalledWith("org_123", "deepl");

    loadLatestOrganizationProviderCredentialMock.mockResolvedValueOnce({
      ok: false,
      code: "machine_translation_not_supported",
      message: "any wording",
      engine: deepl,
    });
    await expect(loadSandboxByokCredential("org_123")).resolves.toEqual(credential);
  });

  it("fails without the key instead of running on another model", async () => {
    loadMachineTranslationKey.mockResolvedValue(null);
    await expect(loadSandboxByokCredential("org_123", deepl)).rejects.toThrow(
      "translation_model_key_missing",
    );
  });
});

describe("loadSandboxByokCredentialForJob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads BYOK from the job organization", async () => {
    selectMock.mockReturnValue({
      from: () => ({
        where: () => ({
          limit: async () => [{ organizationId: "org_123" }],
        }),
      }),
    });
    loadLatestOrganizationProviderCredentialMock.mockResolvedValueOnce({
      ok: true,
      credential: {
        provider: "openai",
        apiKey: "sk-org",
        model: "gpt-6-luna",
      },
    });

    await expect(loadSandboxByokCredentialForJob("job_123")).resolves.toEqual({
      provider: "openai",
      apiKey: "sk-org",
      model: "gpt-6-luna",
    });
  });

  it("uses the model the workspace set for the job's language", async () => {
    cliRunsLara.mockReturnValue(true);
    storedPreferences.mockResolvedValueOnce({
      ...initialPreferences(),
      translationByLocale: { fr: { source: "managed", provider: "lara", id: "lara" } },
    });
    selectMock.mockReturnValue({
      from: () => ({
        where: () => ({
          limit: async () => [
            { organizationId: "org_123", inputPayload: { targetLocales: ["fr-CA"] } },
          ],
        }),
      }),
    });

    await expect(loadSandboxByokCredentialForJob("job_123")).resolves.toEqual({
      managed: true,
      provider: "lara",
      engineId: "lara",
    });
    cliRunsLara.mockReturnValue(false);
  });

  it("returns null when the job has no organization", async () => {
    selectMock.mockReturnValue({
      from: () => ({
        where: () => ({
          limit: async () => [{ organizationId: null }],
        }),
      }),
    });

    await expect(loadSandboxByokCredentialForJob("job_123")).resolves.toBeNull();
    expect(loadLatestOrganizationProviderCredentialMock).not.toHaveBeenCalled();
  });
});
