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
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";
import { defaultChoice, type ModelChoice } from "@/lib/providers/shared/model-preferences";
import { loadSandboxByokCredential } from "@/lib/translation/sandbox-byok";
import "dotenv/config";

import { eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import {
  WORKSPACE_LARA_THINK_FLAG,
  WORKSPACE_LARA_TRANSLATION_FLAG,
} from "@/lib/flags/workos-flag-entities";

import { createProviderCredentialTestFixture } from "./provider-credential.fixture";

const { enqueueActivityLogEventMock, resolveApiAuthContextFromSessionMock } = vi.hoisted(() => ({
  enqueueActivityLogEventMock: vi.fn().mockResolvedValue({
    ok: true,
    value: { createdAt: new Date(), id: "activity-event-1" },
  }),
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/lib/activity-log/activity-log-writer", () => ({
  enqueueActivityLogEvent: enqueueActivityLogEventMock,
  enqueueActivityLogEvents: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

const laraFlag = vi.hoisted(() => ({ enabled: false, think: false }));

vi.mock("@/api/middleware/workspace-feature-flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/middleware/workspace-feature-flag")>();
  return {
    ...actual,
    isWorkspaceFeatureFlagEnabled: async (
      ...args: Parameters<typeof actual.isWorkspaceFeatureFlagEnabled>
    ) =>
      args[0].key === WORKSPACE_LARA_TRANSLATION_FLAG
        ? laraFlag.enabled
        : args[0].key === WORKSPACE_LARA_THINK_FLAG
          ? laraFlag.think
          : actual.isWorkspaceFeatureFlagEnabled(...args),
  };
});

const client = testClient<AppType>(app);
const fixture = createProviderCredentialTestFixture(client);

describe("providerCredentialRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    laraFlag.enabled = false;
    laraFlag.think = false;
    await fixture.cleanup();
  });

  it("keeps managed routing when connecting and rotating keys and protects assigned keys", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const param = { organizationSlug: identity.organization.slug ?? "missing-slug" };
    const route = client.api.orgs[":organizationSlug"]["provider-credential"];
    const connect = (apiKey: string) =>
      fixture.upsertProviderCredentialViaApi(identity, {
        provider: "openai",
        apiKey,
        defaultModel: "gpt-5.5",
      });
    expect((await connect("sk-example-key")).status).toBe(200);
    const id = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const read = async () => (await route.models.$get({ param }, { headers })).json();
    expect(await read()).toMatchObject({
      models: { preferences: { translation: { source: "managed", id: "gpt-6-luna" } } },
    });
    const update = (source: "byok" | "managed", provider: "openai" | "anthropic", id: string) =>
      route.models.$put(
        { param, json: { capability: "translation", choice: { source, provider, id } } },
        { headers },
      );
    expect((await update("managed", "openai", "bad")).status).toBe(400);
    expect((await update("byok", "anthropic", "claude-sonnet-4-6")).status).toBe(404);
    expect((await update("byok", "openai", "gpt-5.4-mini")).status).toBe(200);
    expect((await connect("sk-rotated-test")).status).toBe(200);
    expect(await loadSandboxByokCredential(id)).toMatchObject({
      provider: "openai",
      apiKey: "sk-rotated-test",
      model: "gpt-5.4-mini",
    });
    expect(
      await resolveHyperlocaliseAgentLanguageModel({ organizationId: id, projectId: null }),
    ).toMatchObject({
      source: "gateway",
      modelId: "openai/gpt-6-luna",
    });
    expect(JSON.stringify(await read())).not.toContain("sk-rotated");
    const remove = () => route.$delete({ param, query: { provider: "openai" } }, { headers });
    expect((await remove()).status).toBe(400);
    expect((await update("managed", "anthropic", "claude-sonnet-4-6")).status).toBe(200);
    expect((await remove()).status).toBe(204);
    expect(await loadSandboxByokCredential(id)).toMatchObject({
      managed: true,
      model: "claude-sonnet-4-6",
    });
    await expect(
      loadSandboxByokCredential(id, { source: "byok", provider: "openai", id: "gpt-5.4-mini" }),
    ).rejects.toThrow("translation_model_key_missing");
  });
  it("saves a model for one language, protects its key, and takes it away again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const param = { organizationSlug: identity.organization.slug ?? "missing-slug" };
    const route = client.api.orgs[":organizationSlug"]["provider-credential"];
    const own = { source: "byok", provider: "openai", id: "gpt-5.4-mini" } as const;
    const save = (locale: string, choice: ModelChoice | null) =>
      route.models.$put(
        { param, json: { capability: "translationByLocale", locale, choice } },
        { headers },
      );
    const saved = async () => {
      const body = await (await route.models.$get({ param }, { headers })).json();
      return "models" in body ? body.models.preferences.translationByLocale : null;
    };
    const removeKey = async () =>
      (await route.$delete({ param, query: { provider: "openai" } }, { headers })).status;

    // There is no key yet, and the engine is switched off for the workspace.
    expect((await save("fr", own)).status).toBe(404);
    expect((await save("fr", { source: "managed", provider: "lara", id: "lara" })).status).toBe(
      403,
    );
    expect((await save("not a language", defaultChoice)).status).toBe(400);
    expect(await saved()).toEqual({});

    await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "openai",
      apiKey: "sk-example-key",
      defaultModel: "gpt-5.5",
    });
    expect((await save("fr", own)).status).toBe(200);
    expect((await save("ja-JP", defaultChoice)).status).toBe(200);
    expect(await saved()).toEqual({ fr: own, "ja-JP": defaultChoice });
    expect(await removeKey()).toBe(400);

    expect((await save("fr", null)).status).toBe(200);
    expect(await saved()).toEqual({ "ja-JP": defaultChoice });
    expect(await removeKey()).toBe(204);
  });

  it("saves Lara as the translation default and refuses it for other capabilities", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const param = { organizationSlug: identity.organization.slug ?? "missing-slug" };
    const models = client.api.orgs[":organizationSlug"]["provider-credential"].models;
    const lara = { source: "managed", provider: "lara", id: "lara" } as const;

    const save = () =>
      models.$put({ param, json: { capability: "translation", choice: lara } }, { headers });

    const unavailable = await save();
    expect(unavailable.status).toBe(403);
    await expect(unavailable.json()).resolves.toMatchObject({
      error: "machine_translation_unavailable",
    });
    await expect((await models.$get({ param }, { headers })).json()).resolves.toMatchObject({
      models: {
        machineTranslationEngines: [],
        preferences: { translation: { provider: "openai" } },
      },
    });

    laraFlag.enabled = true;
    const saved = await save();
    expect(saved.status).toBe(200);
    for (const capability of ["ask", "coding", "proofreading"] as const) {
      const refused = await models.$put(
        { param, json: { capability, choice: lara as never } },
        { headers },
      );
      expect(refused.status).toBe(400);
    }
    await expect((await models.$get({ param }, { headers })).json()).resolves.toMatchObject({
      models: {
        machineTranslationEngines: [{ provider: "lara", id: "lara" }],
        preferences: { translation: lara, ask: { provider: "openai" } },
      },
    });

    const id = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    await expect(loadSandboxByokCredential(id)).resolves.toEqual({
      managed: true,
      provider: "lara",
      engineId: "lara",
    });
    expect(
      await resolveHyperlocaliseAgentLanguageModel({ organizationId: id, projectId: null }),
    ).toMatchObject({
      modelId: "openai/gpt-6-luna",
    });
  });

  it("offers Lara Think only where both Lara and Lara Think are on", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const param = { organizationSlug: identity.organization.slug ?? "missing-slug" };
    const models = client.api.orgs[":organizationSlug"]["provider-credential"].models;
    const think = { source: "managed", provider: "lara", id: "lara-think-low" } as const;
    const offered = async () => {
      const body = await (await models.$get({ param }, { headers })).json();
      return "models" in body ? body.models.machineTranslationEngines.map(({ id }) => id) : null;
    };
    const save = async () =>
      (
        await models.$put(
          { param, json: { capability: "translation", choice: think } },
          { headers },
        )
      ).status;

    laraFlag.think = true;
    expect([await offered(), await save()]).toEqual([[], 403]);
    laraFlag.enabled = true;
    laraFlag.think = false;
    expect([await offered(), await save()]).toEqual([["lara"], 403]);
    laraFlag.think = true;
    expect([await offered(), await save()]).toEqual([["lara", "lara-think-low"], 200]);
  });

  it("connects DeepL, translates with it, and keeps the key while it is in use", async () => {
    const answers = vi.fn(async () => Response.json({ message: "Forbidden" }, { status: 403 }));
    vi.stubGlobal("fetch", answers);
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const param = { organizationSlug: identity.organization.slug ?? "missing-slug" };
    const route = client.api.orgs[":organizationSlug"]["provider-credential"];
    const deepl = { source: "byok", provider: "deepl", id: "deepl" } as const;
    const connect = () =>
      route.engines.$put(
        { param, json: { provider: "deepl", apiKey: "deepl-key:fx" } },
        { headers },
      );
    const choose = async (choice: ModelChoice) =>
      (await route.models.$put({ param, json: { capability: "translation", choice } }, { headers }))
        .status;
    const read = async () => (await route.models.$get({ param }, { headers })).json();
    const remove = async () =>
      (await route.engines.$delete({ param, query: { provider: "deepl" } }, { headers })).status;

    const refused = await connect();
    expect(refused.status).toBe(422);
    await expect(refused.json()).resolves.toMatchObject({ message: "key_refused" });
    expect(await choose(deepl)).toBe(404);

    answers.mockImplementation(async () =>
      Response.json([{ lang: "EN", usable_as_source: true, usable_as_target: true }]),
    );
    expect((await connect()).status).toBe(204);
    expect(await read()).toMatchObject({
      models: {
        engineConnections: [{ provider: "deepl", maskedApiKeySuffix: "••••y:fx" }],
        preferences: { translation: { source: "managed", provider: "openai" } },
      },
    });
    expect(await choose(deepl)).toBe(200);
    expect(JSON.stringify(await read())).not.toContain("deepl-key");
    const id = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    expect(await loadSandboxByokCredential(id)).toEqual({
      managed: false,
      provider: "deepl",
      apiKey: "deepl-key:fx",
    });

    expect(await remove()).toBe(400);
    expect(await choose(defaultChoice)).toBe(200);
    expect(await remove()).toBe(204);
    expect(await remove()).toBe(404);
  });

  it("does not let a member connect or remove a DeepL key", async () => {
    const identity = fixture.createWorkosIdentityWithRole("member");
    const headers = await fixture.authHeadersFor(identity);
    const param = { organizationSlug: identity.organization.slug ?? "missing-slug" };
    const { engines } = client.api.orgs[":organizationSlug"]["provider-credential"];
    const provider = "deepl" as const;
    expect(
      (await engines.$put({ param, json: { provider, apiKey: "key" } }, { headers })).status,
    ).toBe(403);
    expect((await engines.$delete({ param, query: { provider } }, { headers })).status).toBe(403);
  });

  it("stores an encrypted provider credential for org admins", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );

    const identity = fixture.createWorkosIdentityWithRole("admin");
    const response = await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "openai",
      apiKey: "sk-live-provider-key",
      defaultModel: "gpt-5.5",
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      providerCredential: {
        provider: "openai",
        defaultModel: "gpt-5.5",
        maskedApiKeySuffix: "••••-key",
      },
    });

    const authContext = globalThis.__testApiAuthContext;
    const [storedCredential] = await db
      .select()
      .from(schema.organizationLlmProviderCredentials)
      .where(
        eq(
          schema.organizationLlmProviderCredentials.organizationId,
          authContext?.organization.localOrganizationId ?? "missing-org-id",
        ),
      );
    expect(authContext).toBeDefined();
    expect(storedCredential?.ciphertext).not.toContain("sk-live-provider-key");
    expect(storedCredential?.maskedApiKeySuffix).toBe("••••-key");
    expect(enqueueActivityLogEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "integration_connected",
        payload: {
          connectionId: `${authContext?.organization.localOrganizationId}:openai`,
          integrationKind: "openai",
        },
      }),
    );
  });

  it("does not record a new connection when rotating an existing provider credential", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );

    const identity = fixture.createWorkosIdentityWithRole("admin");
    const firstResponse = await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "openai",
      apiKey: "sk-live-provider-key",
      defaultModel: "gpt-5.5",
    });
    expect(firstResponse.status).toBe(200);
    enqueueActivityLogEventMock.mockClear();

    const updateResponse = await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "openai",
      apiKey: "sk-rotated-provider-key",
      defaultModel: "gpt-5.4",
    });

    expect(updateResponse.status).toBe(200);
    await expect(updateResponse.json()).resolves.toMatchObject({
      providerCredential: {
        provider: "openai",
        defaultModel: "gpt-5.4",
        maskedApiKeySuffix: "••••-key",
      },
    });
    expect(enqueueActivityLogEventMock).not.toHaveBeenCalled();
  });

  it("blocks org members from managing provider credentials", async () => {
    const identity = fixture.createWorkosIdentityWithRole("member");
    const response = await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "openai",
      apiKey: "sk-member-key",
      defaultModel: "gpt-5.5",
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: "forbidden",
    });
  });

  it("allows localization managers to manage provider credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );

    const identity = fixture.createWorkosIdentityWithRole("localization_manager");
    const response = await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "openai",
      apiKey: "sk-manager-key",
      defaultModel: "gpt-5.5",
    });

    expect(response.status).toBe(200);
  });

  it("blocks translators from managing provider credentials", async () => {
    const identity = fixture.createWorkosIdentityWithRole("translator");
    const response = await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "openai",
      apiKey: "sk-translator-key",
      defaultModel: "gpt-5.5",
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: "forbidden",
    });
  });

  it("blocks org members from reading provider credential summaries", async () => {
    const ownerIdentity = fixture.createWorkosIdentity();
    const memberIdentity = fixture.createWorkosIdentityForOrganization(
      ownerIdentity.organization,
      "member",
    );
    const organizationSlug = ownerIdentity.organization.slug ?? "missing-slug";

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );

    await fixture.upsertProviderCredentialViaApi(ownerIdentity, {
      provider: "openai",
      apiKey: "sk-owner-key",
      defaultModel: "gpt-5.5",
    });

    const response = await client.api.orgs[":organizationSlug"]["provider-credential"].$get(
      {
        param: { organizationSlug },
      },
      { headers: await fixture.authHeadersFor(memberIdentity) },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "forbidden" });
  });

  it("lists multiple provider credentials independently", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );

    const identity = fixture.createWorkosIdentity();
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const headers = await fixture.authHeadersFor(identity);

    await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "openai",
      apiKey: "sk-openai-key",
      defaultModel: "gpt-5.5",
    });
    await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "anthropic",
      apiKey: "sk-anthropic-key",
      defaultModel: "claude-sonnet-4-6",
    });

    const listResponse = await client.api.orgs[":organizationSlug"]["provider-credential"].$get(
      {
        param: { organizationSlug },
      },
      { headers },
    );

    expect(listResponse.status).toBe(200);
    await expect(listResponse.json()).resolves.toMatchObject({
      providerCredentials: expect.arrayContaining([
        expect.objectContaining({ provider: "openai" }),
        expect.objectContaining({ provider: "anthropic" }),
      ]),
    });

    const deleteResponse = await client.api.orgs[":organizationSlug"][
      "provider-credential"
    ].$delete(
      {
        param: { organizationSlug },
        query: { provider: "openai" },
      },
      { headers },
    );

    expect(deleteResponse.status).toBe(204);

    const remainingResponse = await client.api.orgs[":organizationSlug"][
      "provider-credential"
    ].$get(
      {
        param: { organizationSlug },
      },
      { headers },
    );

    await expect(remainingResponse.json()).resolves.toMatchObject({
      providerCredentials: [expect.objectContaining({ provider: "anthropic" })],
      providerCredential: expect.objectContaining({ provider: "anthropic" }),
    });
  });

  it("reveals a stored provider credential only after explicit confirmation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );

    const identity = fixture.createWorkosIdentity();
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const headers = await fixture.authHeadersFor(identity);

    await fixture.upsertProviderCredentialViaApi(identity, {
      provider: "openai",
      apiKey: "sk-reveal-provider-key",
      defaultModel: "gpt-5.5",
    });

    enqueueActivityLogEventMock.mockClear();

    const revealResponse = await client.api.orgs[":organizationSlug"]["provider-credential"][
      "reveal"
    ].$post(
      {
        param: { organizationSlug },
        json: {
          confirmed: true,
        },
      },
      { headers },
    );

    expect(revealResponse.status).toBe(200);
    await expect(revealResponse.json()).resolves.toMatchObject({
      providerCredential: {
        apiKey: "sk-reveal-provider-key",
        summary: {
          provider: "openai",
          defaultModel: "gpt-5.5",
        },
      },
    });
    expect(enqueueActivityLogEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "integration_credential_revealed",
        payload: expect.objectContaining({ integrationKind: "openai" }),
        targetKind: "integration",
      }),
    );
  });
});
