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
import { AutumnError } from "autumn-js";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { holdLaraCredit, releaseLaraCredit } from "./lara-credit-hold";

const mocks = vi.hoisted(() => ({
  check: vi.fn(),
  finalize: vi.fn(),
  loadCredential: vi.fn(),
  env: {} as Record<string, number | undefined>,
}));

vi.mock("autumn-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("autumn-js")>()),
  Autumn: class {
    check = mocks.check;
    balances = { finalize: mocks.finalize };
  },
}));
vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("@/lib/providers/organization-language-model", () => ({
  loadLatestOrganizationProviderCredential: mocks.loadCredential,
}));

const RATE = "LARA_THINK_LOW_CUSTOMER_USD_PER_MILLION_CHARACTERS";
const HOLD_ID = "lara-think:job:job_1:run:run_1";

function hold(characters = 500_000) {
  return holdLaraCredit({
    organizationId: "org_1",
    model: null,
    workKey: "job:job_1:run:run_1",
    characters: () => characters,
    autumnApiKey: "am_test",
  });
}

function autumnError(statusCode: number) {
  return new AutumnError("SECRET balance", {
    response: new Response(null, { status: statusCode }),
    request: new Request("https://autumn.test"),
    body: "",
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  // Not a real rate: it makes the expected cost easy to read.
  mocks.env[RATE] = 2;
  mocks.loadCredential.mockResolvedValue({
    engine: { source: "managed", provider: "lara", id: "lara-think-low" },
  });
  mocks.check.mockResolvedValue({ allowed: true });
});

describe("holdLaraCredit", () => {
  it("holds the estimated customer cost under the key the usage is recorded with", async () => {
    await expect(hold()).resolves.toEqual({ ok: true, value: HOLD_ID });

    expect(mocks.check).toHaveBeenCalledExactlyOnceWith({
      customerId: "org_1",
      featureId: "ai_tokens",
      requiredBalance: 1,
      sendEvent: true,
      lock: { enabled: true, lockId: HOLD_ID, expiresAt: expect.any(Number) },
    });
    expect(mocks.check.mock.calls[0]![0].lock.expiresAt).toBeGreaterThan(Date.now());
  });

  it("refuses work the workspace's credit does not cover", async () => {
    mocks.check.mockResolvedValue({ allowed: false });

    await expect(hold()).resolves.toMatchObject({
      ok: false,
      error: { code: "ai_credit_too_low" },
    });
  });

  it("reuses the hold an earlier attempt made", async () => {
    mocks.check.mockRejectedValue(autumnError(409));

    await expect(hold()).resolves.toEqual({ ok: true, value: HOLD_ID });
  });

  it("refuses the work when Autumn gives no answer", async () => {
    mocks.check.mockRejectedValue(autumnError(500));

    await expect(hold()).resolves.toMatchObject({
      ok: false,
      error: { code: "ai_features_check_failed" },
    });
  });

  it("refuses the work when Lara Think has no customer rate", async () => {
    mocks.env[RATE] = undefined;

    await expect(hold()).resolves.toMatchObject({
      ok: false,
      error: { code: "ai_features_check_failed" },
    });
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it.each([
    ["standard Lara", { engine: { source: "managed", provider: "lara", id: "lara" } }],
    [
      "DeepL on the workspace's key",
      { engine: { source: "byok", provider: "deepl", id: "deepl" } },
    ],
    ["an LLM", { managed: true, provider: "openai", model: "gpt-5" }],
  ])("holds nothing for %s and does not count its characters", async (_name, credential) => {
    mocks.loadCredential.mockResolvedValue(credential);
    const characters = vi.fn(() => 10);

    await expect(
      holdLaraCredit({
        organizationId: "org_1",
        model: null,
        workKey: "job:job_1:run:run_1",
        characters,
        autumnApiKey: "am_test",
      }),
    ).resolves.toEqual({ ok: true, value: null });
    expect(characters).not.toHaveBeenCalled();
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("holds nothing when there is nothing to send", async () => {
    await expect(hold(0)).resolves.toEqual({ ok: true, value: null });
    expect(mocks.check).not.toHaveBeenCalled();
  });
});

describe("releaseLaraCredit", () => {
  const release = (holdId: string | null) =>
    releaseLaraCredit({ organizationId: "org_1", holdId, autumnApiKey: "am_test" });

  it("gives the held credit back without charging it", async () => {
    await release(HOLD_ID);

    expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith({
      customerId: "org_1",
      lockId: HOLD_ID,
      action: "release",
    });
  });

  it("does nothing without a hold", async () => {
    await release(null);
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it("does not fail finished work when the release fails", async () => {
    mocks.finalize.mockRejectedValue(autumnError(500));
    await expect(release(HOLD_ID)).resolves.toBeUndefined();
  });
});
