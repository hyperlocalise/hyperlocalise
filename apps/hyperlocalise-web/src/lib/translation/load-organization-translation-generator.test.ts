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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ getManagedLaraClient: vi.fn() }));
vi.mock("@/lib/providers/lara/managed-lara-client", () => ({
  getManagedLaraClient: mocks.getManagedLaraClient,
}));

import { db, schema } from "@/lib/database/client";
import {
  encryptProviderCredential,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";

import { createProjectTestFixture } from "../../api/routes/project/project.fixture";
import {
  loadOrganizationTranslationGenerator,
  loadContentEditorSuggestionModel,
  OrganizationModelResolver,
} from "./generation";
import { setModelPreference } from "@/lib/providers/model-preferences";

const projectFixture = createProjectTestFixture();

async function insertProviderCredential(input: {
  organizationId: string;
  userId: string;
  provider: "openai" | "anthropic" | "gemini" | "groq" | "mistral";
  defaultModel: string;
}) {
  const encrypted = unwrapProviderCredentialCrypto(
    encryptProviderCredential("test-provider-api-key"),
  );

  await db.insert(schema.organizationLlmProviderCredentials).values({
    organizationId: input.organizationId,
    createdByUserId: input.userId,
    updatedByUserId: input.userId,
    provider: input.provider,
    defaultModel: input.defaultModel,
    maskedApiKeySuffix: "••••-key",
    encryptionAlgorithm: encrypted.algorithm,
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    keyVersion: encrypted.keyVersion,
    lastValidatedAt: new Date(),
  });
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
  vi.restoreAllMocks();
});

describe("loadOrganizationTranslationGenerator", () => {
  it("returns the organization BYOK provider when configured", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    await insertProviderCredential({
      organizationId: organization.id,
      userId: user.id,
      provider: "gemini",
      defaultModel: "gemini-2.5-flash",
    });

    const result = await loadOrganizationTranslationGenerator(project.id);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.project.name).toBe(project.name);
    expect(typeof result.translateStringJob).toBe("function");
  });

  it("falls back to the managed translation model when no BYOK credential exists", async () => {
    const { project } = await projectFixture.createStoredProjectFixture();

    const result = await loadOrganizationTranslationGenerator(project.id);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(typeof result.translateStringJob).toBe("function");
  });

  it.each([
    ["with our key set", true],
    ["without our key", false],
  ])(
    "never runs a workspace on Lara on an LLM, except for editor requests a translation cannot answer, %s",
    async (_name, hasKey) => {
      mocks.getManagedLaraClient.mockReturnValue(hasKey ? {} : null);
      const lara = { source: "managed", provider: "lara", id: "lara" } as const;
      const { organization, project } = await projectFixture.createStoredProjectFixture();
      await setModelPreference(organization.id, { capability: "translation", choice: lara });

      const expected = hasKey
        ? { ok: true, engine: "lara" }
        : { ok: false, code: "machine_translation_not_supported" };
      expect(await loadOrganizationTranslationGenerator(project.id)).toMatchObject(expected);
      expect(
        await new OrganizationModelResolver().resolve(project.id, organization.id, lara),
      ).toMatchObject(expected);
      expect(
        await loadContentEditorSuggestionModel(project.id, { acceptsMachineTranslation: true }),
      ).toMatchObject(expected);
      expect(await loadContentEditorSuggestionModel(project.id)).toMatchObject({
        ok: true,
        modelId: "openai/gpt-6-luna",
        credentialSource: "gateway",
      });
    },
  );

  it("fails when the project does not exist", async () => {
    const result = await loadOrganizationTranslationGenerator(`proj_${randomUUID()}`);

    expect(result).toEqual({
      ok: false,
      code: "translation_project_not_found",
      message: expect.stringContaining("was not found"),
    });
  });

  it("does not load another organization's project or BYOK", async () => {
    const { project } = await projectFixture.createStoredProjectFixture();

    const result = await loadOrganizationTranslationGenerator(project.id, randomUUID());

    expect(result).toEqual({
      ok: false,
      code: "translation_project_not_found",
      message: expect.stringContaining("was not found"),
    });
  });
});
