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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/billing/autumn-config", () => ({ getAutumnApiUrl: () => "https://autumn.test" }));

import { env } from "@/lib/env";

import { autoTopupIsComing, turnOffAutoTopup } from "./auto-topup";

const item = { feature_id: "ai_tokens", price: { interval: "one_off", billing_method: "prepaid" } };
const topup = {
  feature_id: "ai_tokens",
  enabled: true,
  threshold: 5,
  quantity: 20,
  purchase_limit: { limit_type: "amount", interval: "month", limit: 100, amount: 80, count: 4 },
  suspension: null,
};

function customer({
  plan = {},
  settings = {},
  paymentMethod = { id: "pm_1" } as unknown,
}: {
  plan?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  paymentMethod?: unknown;
} = {}) {
  return {
    payment_method: paymentMethod,
    subscriptions: [
      { plan_id: "growth", status: "active", add_on: false, plan: { items: [item] }, ...plan },
    ],
    billing_controls: { auto_topups: [{ ...topup, ...settings }] },
  };
}

function answer(body: unknown, status = 200) {
  const fetchMock = vi.fn(async (_url: URL, _init: RequestInit) => Response.json(body, { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const originalSecret = env.AUTUMN_WEBHOOK_SECRET;

beforeEach(() => {
  Object.assign(env, { AUTUMN_WEBHOOK_SECRET: "whsec_test" });
});

afterEach(() => {
  Object.assign(env, { AUTUMN_WEBHOOK_SECRET: originalSecret });
  vi.unstubAllGlobals();
});

describe("autoTopupIsComing", () => {
  it("asks Autumn for the workspace, in the version that says why top-ups are paused", async () => {
    const fetchMock = answer(customer());
    expect(await autoTopupIsComing("org_1", "key")).toBe(true);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://autumn.test/v1/customers.get");
    expect(init.headers).toMatchObject({ authorization: "Bearer key", "x-api-version": "2.8.0" });
    expect(JSON.parse(init.body as string)).toMatchObject({ customer_id: "org_1" });
  });

  it.each([
    ["it is off", { settings: { enabled: false } }],
    ["the threshold is 0", { settings: { threshold: 0 } }],
    ["payments failed", { settings: { suspension: { reason: "consecutive_failures" } } }],
    ["the next one passes the monthly limit", { settings: { quantity: 21 } }],
    ["there is no card", { paymentMethod: null }],
    ["the plan is Free", { plan: { plan_id: "free" } }],
    ["the plan is a dated Free", { plan: { plan_id: "free_2027" } }],
    ["the plan ended", { plan: { status: "expired" } }],
    ["the plan doesn't sell AI credit", { plan: { plan: { items: [] } } }],
    ["it is for something else", { settings: { feature_id: "seats" } }],
  ])("is false when %s", async (_why, change) => {
    answer(customer(change));
    expect(await autoTopupIsComing("org_1", "key")).toBe(false);
  });

  it("is false when Autumn's webhooks can't tell us that top-ups fail", async () => {
    Object.assign(env, { AUTUMN_WEBHOOK_SECRET: undefined });
    const fetchMock = answer(customer());
    expect(await autoTopupIsComing("org_1", "key")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("has no limit without a purchase limit", async () => {
    answer(customer({ settings: { purchase_limit: { limit: null }, quantity: 500 } }));
    expect(await autoTopupIsComing("org_1", "key")).toBe(true);
  });

  it("starts again when the period of the limit is over", async () => {
    const limit = { ...topup.purchase_limit, amount: 100 };
    answer(
      customer({ settings: { purchase_limit: { ...limit, next_reset_at: Date.now() + 1e6 } } }),
    );
    expect(await autoTopupIsComing("org_1", "key")).toBe(false);
    answer(customer({ settings: { purchase_limit: { ...limit, next_reset_at: Date.now() - 1 } } }));
    expect(await autoTopupIsComing("org_1", "key")).toBe(true);
  });

  it("is false when Autumn can't be read", async () => {
    answer({ message: "down" }, 500);
    expect(await autoTopupIsComing("org_1", "key")).toBe(false);
    answer({ subscriptions: "?" });
    expect(await autoTopupIsComing("org_1", "key")).toBe(false);
  });
});

describe("turnOffAutoTopup", () => {
  it("keeps the amounts and sends nothing about what was charged", async () => {
    const fetchMock = answer(customer());
    await turnOffAutoTopup("org_1", "key");
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(String(url)).toBe("https://autumn.test/v1/customers.update");
    expect(JSON.parse(init.body as string)).toEqual({
      customer_id: "org_1",
      billing_controls: {
        auto_topups: [
          {
            feature_id: "ai_tokens",
            enabled: false,
            threshold: 5,
            quantity: 20,
            purchase_limit: { limit_type: "amount", interval: "month", limit: 100 },
          },
        ],
      },
    });
  });

  it("does nothing when it is off already", async () => {
    const fetchMock = answer(customer({ settings: { enabled: false } }));
    await turnOffAutoTopup("org_1", "key");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
