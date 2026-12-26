import { describe, expect, it, vi } from "vite-plus/test";

import vectors from "../test-vectors/experiments.json";
import { createOtaClient, MIN_POLL_INTERVAL_MS } from "./client";
import { createMemoryStorage, type OtaStorage } from "./storage";

const MAIN = vectors.defaultHash;
const PACK = "11111111111111111111111111111111";
const OTHER = "22222222222222222222222222222222";
const API = "https://public-api.hyperlocalise.com";
const FLAG = "checkout-headline";

type Reply = { status?: number | null; body?: unknown };

function release(hash: string, text: string, overrides: Record<string, unknown> = {}) {
  return {
    [`/${hash}/manifest.json`]: {
      body: {
        schema_version: 1,
        format: "json",
        files: ["/app.json"],
        languages: ["fr-FR"],
        language_mapping: {},
        timestamp: 100,
        content: { "fr-FR": ["/content/fr-FR/app.json"] },
        ...overrides,
      },
    },
    [`/${hash}/content/fr-FR/app.json`]: { body: { title: text } },
  } satisfies Record<string, Reply>;
}

function inVersion(hash?: string, variant = "treatment"): Reply {
  return {
    body: {
      key: FLAG,
      value: true,
      reason: "SPLIT",
      variant,
      ...(hash ? { metadata: { ota: { hash, branch: "main", format: "json" } } } : {}),
    },
  };
}

function setup({
  hyperlab,
  storage = createMemoryStorage(),
  startsAt = 1_000_000,
  files = {},
  experiment = {},
}: {
  hyperlab: Reply | ((body: { context: Record<string, unknown> }) => Reply | Promise<Reply>);
  storage?: OtaStorage;
  startsAt?: number;
  files?: Record<string, Reply>;
  experiment?: Record<string, unknown>;
}) {
  const state = {
    hyperlab,
    files: { ...release(MAIN, "Par défaut"), ...release(PACK, "Version B"), ...files } as Record<
      string,
      Reply
    >,
    clock: startsAt,
  };
  const calls: { url: string; init: RequestInit }[] = [];
  const errors: string[] = [];
  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const { pathname } = new URL(url);
    let reply: Reply | undefined;
    if (pathname.startsWith("/ofrep/")) {
      reply =
        typeof state.hyperlab === "function"
          ? await state.hyperlab(JSON.parse(String(init.body)))
          : state.hyperlab;
    } else {
      reply = state.files[pathname.replace(/^\/ota/, "")] ?? { status: 404 };
    }
    if (reply.status === null) {
      throw new TypeError("fetch failed");
    }
    return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200 });
  };
  const client = createOtaClient({
    hash: MAIN,
    fetch: fetch as typeof globalThis.fetch,
    storage,
    now: () => state.clock,
    onError: (error) => errors.push(error.code),
    experiment: { apiKey: "hlk_test", flagKey: FLAG, targetingKey: "visitor-123", ...experiment },
  });
  const asked = () => calls.filter(({ url }) => url.includes("/ofrep/"));
  return { client, state, calls, asked, errors, storage };
}

const title = async (client: ReturnType<typeof setup>["client"]) =>
  (await client.getMessages("fr-FR")).title;

describe("experiment requests", () => {
  it.each(vectors.requests)("asks for $name", async (vector) => {
    const { client, asked } = setup({
      hyperlab: inVersion(),
      experiment: {
        flagKey: vector.flagKey,
        targetingKey: vector.targetingKey,
        attributes: vector.attributes,
      },
    });
    await client.getExperiment();
    const [{ url, init }] = asked() as [{ url: string; init: RequestInit }];
    expect(url).toBe(`${API}${vector.path}`);
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("X-API-Key")).toBe("hlk_test");
    expect(JSON.parse(String(init.body))).toEqual(vector.body);
  });
});

describe("experiment answers", () => {
  it.each(vectors.answers)("reads $name", async ({ status, body, expected }) => {
    const { client, calls } = setup({
      hyperlab: { status, body },
      files: release(OTHER, "Version C"),
    });
    await client.getManifest();
    expect(calls[1]?.url).toContain(
      `${expected.baseUrl ?? `${API}/ota`}/${expected.hash ?? MAIN}/manifest.json`,
    );
    const experiment = await client.getExperiment();
    expect(experiment).toEqual({
      flagKey: FLAG,
      value: expected.value,
      reason: expected.reason,
      ...(expected.variant ? { variant: expected.variant } : {}),
    });
  });

  it.each(vectors.failures)("when $name", async ({ status, usesSavedAnswer }) => {
    const { client, state, asked, errors } = setup({ hyperlab: inVersion(PACK) });
    expect(await title(client)).toBe("Version B");

    state.hyperlab = { status };
    state.clock += MIN_POLL_INTERVAL_MS;
    expect(await title(client)).toBe(usesSavedAnswer ? "Version B" : "Par défaut");
    expect((await client.getExperiment())?.variant).toBe(usesSavedAnswer ? "treatment" : undefined);
    expect(errors).toContain(status === null ? "network_error" : "http_error");

    // A refusal is not asked again until the interval passes; a failure is.
    const before = asked().length;
    await title(client);
    expect(asked().length > before).toBe(usesSavedAnswer);
  });
});

describe("a visitor in an experiment", () => {
  it("keeps the answer across calls and app starts", async () => {
    const storage = createMemoryStorage();
    const first = setup({ hyperlab: inVersion(PACK), storage });
    await title(first.client);
    await title(first.client);
    expect(first.asked()).toHaveLength(1);

    const second = setup({ hyperlab: { status: null }, storage });
    expect(await title(second.client)).toBe("Version B");
    expect(second.calls).toHaveLength(0);
  });

  it("keeps the version offline when an attribute changed, but not for someone else", async () => {
    const storage = createMemoryStorage();
    await title(setup({ hyperlab: inVersion(PACK), storage }).client);

    const upgraded = setup({
      hyperlab: { status: null },
      storage,
      experiment: { attributes: { plan: "paid" } },
    });
    expect(await title(upgraded.client)).toBe("Version B");

    const someoneElse = setup({
      hyperlab: { status: null },
      storage,
      experiment: { targetingKey: "visitor-456" },
    });
    expect(await title(someoneElse.client)).toBe("Par défaut");
    expect(await someoneElse.client.getExperiment()).toBeUndefined();
  });

  it("changes version on sign-in, tells the app and drops the old files", async () => {
    const { client, storage } = setup({
      hyperlab: ({ context }) => inVersion(context.targetingKey === "user-9" ? OTHER : PACK),
      files: release(OTHER, "Version C", { timestamp: 50 }),
    });
    const listener = vi.fn();
    client.subscribe(listener);
    expect(await title(client)).toBe("Version B");
    expect(await client.setVisitor("visitor-123")).toBe(false);
    expect(listener).not.toHaveBeenCalled();

    expect(await client.setVisitor("user-9", { plan: "paid" })).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        hash: OTHER,
        previousHash: PACK,
        timestamp: 50,
        previousTimestamp: 100,
      }),
    );
    expect(await title(client)).toBe("Version C");
    expect(await storage.getItem(`hlota:v1:${PACK}:manifest`)).toBeNull();
    expect(await storage.getItem(`hlota:v1:${PACK}:content:/content/fr-FR/app.json`)).toBeNull();
  });

  it("ignores a late answer for the visitor before", async () => {
    let answerFirst: ((reply: Reply) => void) | undefined;
    const { client } = setup({
      hyperlab: ({ context }) =>
        context.targetingKey === "user-9"
          ? inVersion(OTHER)
          : new Promise<Reply>((resolve) => (answerFirst = resolve)),
      files: release(OTHER, "Version C"),
    });
    const early = client.getExperiment();
    await vi.waitFor(() => expect(answerFirst).toBeDefined());
    await client.setVisitor("user-9");
    answerFirst!(inVersion(PACK));
    await early;
    expect(await title(client)).toBe("Version C");
  });

  it("goes back to the default strings when the experiment ends", async () => {
    const { client, state } = setup({ hyperlab: inVersion(PACK) });
    const listener = vi.fn();
    client.subscribe(listener);
    expect(await title(client)).toBe("Version B");
    state.hyperlab = { body: { key: FLAG, value: false, reason: "STATIC" } };
    expect(await client.refresh()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(await title(client)).toBe("Par défaut");
  });

  it("uses the default distribution when the version's can't be used", async () => {
    const revoked = setup({
      hyperlab: inVersion(PACK),
      files: { [`/${PACK}/manifest.json`]: { status: 404 } },
    });
    expect(await title(revoked.client)).toBe("Par défaut");
    expect(revoked.errors).toEqual(["not_found"]);

    const noFrench = setup({
      hyperlab: inVersion(PACK),
      files: release(PACK, "", { languages: ["de-DE"], content: { "de-DE": [] } }),
    });
    expect(await title(noFrench.client)).toBe("Par défaut");
    expect(noFrench.errors).toEqual(["unknown_locale"]);
    expect(await noFrench.client.getLocales()).toEqual(["fr-FR"]);

    const otherFormat = setup({
      hyperlab: inVersion(PACK),
      files: release(PACK, "", { format: "ios-strings" }),
    });
    expect(await title(otherFormat.client)).toBe("Par défaut");
  });

  it("asks once offline for each call, and reads the saved release", async () => {
    const { client, state, calls } = setup({ hyperlab: inVersion(PACK) });
    await title(client);
    state.hyperlab = { status: null };
    state.files = {};
    state.clock += MIN_POLL_INTERVAL_MS;
    state.files[`/${PACK}/manifest.json`] = { status: null };
    calls.length = 0;
    expect(await title(client)).toBe("Version B");
    // The two default hosts, for Hyperlab and for the manifest.
    expect(calls).toHaveLength(4);
  });
});
