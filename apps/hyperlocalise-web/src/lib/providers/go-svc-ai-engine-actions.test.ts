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
import { randomUUID } from "node:crypto";

import { beforeAll, afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db } from "@/lib/database/client";

import { runGoSvcAiEngineAction } from "./go-svc-ai-engine-actions";

vi.mock("@/lib/activity-log/activity-log-writer", () => ({
  enqueueActivityLogEvent: vi.fn().mockResolvedValue({
    ok: true,
    value: { createdAt: new Date(), id: "activity-event-1" },
  }),
  enqueueActivityLogEvents: vi.fn().mockResolvedValue([]),
}));

const fixture = createAuthTestFixture();
const provider = vi.fn(async () => new Response("{}", { status: 200 }));

async function workspace() {
  const identity = fixture.createWorkosIdentityWithRole("admin");
  await fixture.authHeadersFor(identity);
  const auth = globalThis.__testApiAuthContext!;
  const caller = {
    organizationId: auth.organization.localOrganizationId,
    userId: auth.user.localUserId,
    role: "admin",
  };
  const run = (action: string, payload: Record<string, unknown> = {}) =>
    runGoSvcAiEngineAction(action, { ...caller, ...payload });
  return { caller, run };
}

describe("runGoSvcAiEngineAction", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    await fixture.cleanup();
  });

  it("reads the models and tells who may change them", async () => {
    const { run } = await workspace();
    expect(await run("read_models")).toMatchObject({
      status: 200,
      body: { result: { models: { canManage: true } } },
    });
    expect(await run("read_models", { role: "member" })).toMatchObject({
      body: { result: { models: { canManage: false } } },
    });
  });

  it("connects a model provider, uses it and disconnects it once nothing needs it", async () => {
    vi.stubGlobal("fetch", provider);
    const { run } = await workspace();
    const apiKey = "sk-very-secret-key";
    const connected = await run("connect_key", { provider: "openai", apiKey });
    expect(connected).toEqual({ status: 200, body: { result: { connected: true } } });
    expect(JSON.stringify(await run("read_models"))).not.toContain(apiKey);

    const choose = (source: string, id: string) =>
      run("set_model", {
        body: { capability: "translation", choice: { source, provider: "openai", id } },
      });
    expect(await choose("byok", "gpt-5.4-mini")).toMatchObject({
      status: 200,
      body: {
        result: { preferences: { translation: { source: "byok", id: "gpt-5.4-mini" } } },
      },
    });
    expect(await run("disconnect_key", { provider: "openai" })).toMatchObject({
      status: 400,
      body: { error: "provider_in_use" },
    });
    expect((await choose("managed", "gpt-6-luna")).status).toBe(200);
    expect(await run("disconnect_key", { provider: "openai" })).toEqual({
      status: 200,
      body: { result: { connected: false } },
    });
    expect((await run("disconnect_key", { provider: "openai" })).status).toBe(404);
  });

  it("connects and disconnects a translation engine", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json([{ lang: "EN", usable_as_source: true, usable_as_target: true }]),
      ),
    );
    const { run } = await workspace();
    expect(await run("connect_key", { provider: "deepl", apiKey: "deepl-key:fx" })).toMatchObject({
      status: 200,
    });
    expect((await run("disconnect_key", { provider: "deepl" })).status).toBe(200);
    expect((await run("disconnect_key", { provider: "deepl" })).status).toBe(404);
  });

  it("translates an eval's strings with the workspace's own engine", async () => {
    const answers = vi.fn(async (...[url, init]: Parameters<typeof fetch>) => {
      const sent = new Request(url, init);
      if (!sent.url.includes("/v2/translate")) {
        return Response.json([
          { lang: "EN", usable_as_source: true, usable_as_target: true },
          { lang: "DE", usable_as_source: true, usable_as_target: true },
        ]);
      }
      const { text } = (await sent.json()) as { text: string[] };
      return text[0] === "Too much"
        ? new Response("{}", { status: 456 })
        : Response.json({ translations: [{ text: `de ${text[0]}` }] });
    });
    vi.stubGlobal("fetch", answers);
    const { run } = await workspace();
    const request = {
      model: "deepl/deepl",
      sourceLocale: "en-US",
      targetLocale: "de-DE",
      texts: ["Hello", "Too much"],
    };
    expect(await run("translate", request)).toMatchObject({
      status: 404,
      body: { error: "provider_credential_not_found" },
    });
    await run("connect_key", { provider: "deepl", apiKey: "deepl-key:fx" });
    expect(await run("translate", request)).toEqual({
      status: 200,
      body: {
        result: { translations: [{ text: "de Hello" }, { cause: "provider_quota_exhausted" }] },
      },
    });
    // Without texts it only says whether the engine can be used.
    expect(await run("translate", { ...request, texts: [], userId: "" })).toMatchObject({
      status: 200,
    });
    expect(await run("translate", { ...request, targetLocale: "xh" })).toMatchObject({
      status: 422,
      body: { error: "model_language_unsupported" },
    });
    // Lara runs on our account, so it needs the flag.
    expect((await run("translate", { ...request, model: "lara/lara" })).status).toBe(403);
    expect((await run("translate", { ...request, model: "openai/gpt-6-luna" })).status).toBe(400);
  });

  it("says in plain words when a provider refuses a key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 403 })),
    );
    const { run } = await workspace();
    expect(await run("connect_key", { provider: "deepl", apiKey: "wrong" })).toEqual({
      status: 422,
      body: { error: "provider_validation_failed", message: "The provider refused this key." },
    });
    expect(await run("connect_key", { provider: "openai", apiKey: "wrong" })).toMatchObject({
      status: 422,
      body: { error: "provider_validation_failed", message: expect.stringMatching(/^Couldn't/) },
    });
  });

  it("refuses what it can't use", async () => {
    vi.stubGlobal("fetch", provider);
    const { run } = await workspace();
    expect((await run("connect_key", { provider: "nobody", apiKey: "key" })).status).toBe(400);
    expect((await run("connect_key", { provider: "openai", apiKey: " " })).status).toBe(400);
    expect((await run("disconnect_key", { provider: "lara" })).status).toBe(400);
    expect((await run("set_model", { body: { capability: "nothing" } })).body.error).toBe(
      "invalid_provider_model",
    );
    expect((await run("reveal_key", { provider: "openai" })).body.error).toBe(
      "unknown_ai_engine_action",
    );
    expect((await run("read_models", { organizationId: "" })).status).toBe(400);
    expect((await run("read_models", { organizationId: randomUUID() })).status).toBe(404);
    expect(provider).not.toHaveBeenCalled();
  });
});
