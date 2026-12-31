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
import { describe, expect, it } from "vite-plus/test";

import {
  AUTUMN_BILLING_WRITE_ROUTE_NAMES,
  checkAutumnRequest,
  hasContractPlan,
  getAutumnRouteNameFromPath,
} from "@/lib/billing/autumn-route-access";
import { isErr } from "@/lib/primitives/result/results";

describe("autumn route access", () => {
  it("parses Autumn route names from API paths", () => {
    const readRoute = getAutumnRouteNameFromPath("/api/autumn/getOrCreateCustomer");
    const writeRoute = getAutumnRouteNameFromPath("/api/autumn/openCustomerPortal/extra");
    const outsideRoute = getAutumnRouteNameFromPath("/api/other");

    if (isErr(readRoute) || isErr(writeRoute)) {
      throw new Error("Expected Autumn route names to parse");
    }

    expect(readRoute.value).toBe("getOrCreateCustomer");
    expect(writeRoute.value).toBe("openCustomerPortal");
    expect(outsideRoute).toMatchObject({
      ok: false,
      error: { code: "autumn_route_outside_prefix" },
    });
  });

  it("tracks billing write routes", () => {
    expect([...AUTUMN_BILLING_WRITE_ROUTE_NAMES].sort()).toEqual(
      ["attach", "multiAttach", "openCustomerPortal", "setupPayment", "updateSubscription"].sort(),
    );
  });

  it.each([
    ["getOrCreateCustomer", { expand: ["invoices"] }],
    ["getOrCreateCustomer", {}],
    ["listPlans", {}],
    ["attach", { planId: "growth", successUrl: "https://app.test/billing" }],
    ["updateSubscription", { planId: "growth", cancelAction: "uncancel" }],
    ["openCustomerPortal", { returnUrl: "https://app.test/billing" }],
    ["openCustomerPortal", null],
  ])("takes what the web app sends: %s %j", (route, body) => {
    expect(checkAutumnRequest(route, body)).toMatchObject({ ok: true });
  });

  it.each(["enterprise", "Enterprise", "enterprise_acme"])(
    "doesn't start, cancel or restore %s",
    (planId) => {
      for (const [route, body] of [
        ["attach", { planId }],
        ["updateSubscription", { planId, cancelAction: "cancel_end_of_cycle" }],
        ["updateSubscription", { planId, cancelAction: "uncancel" }],
      ] as const) {
        expect(checkAutumnRequest(route, body)).toMatchObject({
          error: { code: "enterprise_needs_contract" },
        });
      }
    },
  );

  it("knows a workspace with a contract, also beside another plan", () => {
    const free = { planId: "free", status: "active" };
    expect(hasContractPlan([free, { planId: "enterprise_acme", status: "active" }])).toBe(true);
    expect(hasContractPlan([free, { planId: "enterprise", status: "expired" }])).toBe(false);
    expect(hasContractPlan([free, { planId: "enterprise", status: "scheduled" }])).toBe(true);
    expect(hasContractPlan(undefined)).toBe(false);
  });

  it.each([
    ["getOrCreateCustomer", { note: "x" }],
    ["getOrCreateCustomer", { expand: ["subscriptions.plan"] }],
    ["getOrCreateCustomer", JSON.parse('{"__proto__":{"note":"x"}}')],
    ["listPlans", { note: "x" }],
    ["attach", { planId: "growth", note: "x" }],
    ["attach", { planId: ["growth"] }],
    ["attach", "growth"],
    ["updateSubscription", { planId: "growth", cancelAction: "other" }],
    ["openCustomerPortal", { note: "x" }],
    ["multiAttach", {}],
    ["listEvents", {}],
  ])("refuses anything else: %s %j", (route, body) => {
    expect(checkAutumnRequest(route, body)).toMatchObject({
      error: { code: "billing_change_not_allowed" },
    });
  });
});
