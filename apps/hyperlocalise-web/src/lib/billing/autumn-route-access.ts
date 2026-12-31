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
import { autumnPlanIds } from "@/lib/billing/autumn-ids";
import { err, ok, type Result } from "@/lib/primitives/result/results";

/** Autumn handler route names that mutate billing state (admin-only). */
export const AUTUMN_BILLING_WRITE_ROUTE_NAMES = new Set([
  "attach",
  "updateSubscription",
  "multiAttach",
  "setupPayment",
  "openCustomerPortal",
]);

/**
 * What the Billing page may ask for on each write route. Autumn takes much more, such as changes to a
 * plan, which only we make. A route without an entry is not for the browser.
 */
const WRITE_ROUTE_FIELDS = new Map([
  ["attach", new Set(["planId", "successUrl", "redirectMode"])],
  ["updateSubscription", new Set(["planId", "cancelAction"])],
  ["openCustomerPortal", new Set(["returnUrl"])],
]);

/** A plan that comes with a contract, so nobody can start it in the app. */
export function isSalesLedPlan(planId: string) {
  return planId.toLowerCase().split(/[_-]/)[0] === autumnPlanIds.enterprise;
}

export type BillingWriteRefusal = {
  code: "billing_change_not_allowed" | "enterprise_needs_contract";
};

/** Checks the body of a request to a write route before Autumn gets it. */
export function checkBillingWrite(
  routeName: string,
  body: unknown,
): Result<void, BillingWriteRefusal> {
  const fields = WRITE_ROUTE_FIELDS.get(routeName);
  const input = body ?? {};
  if (
    !fields ||
    typeof input !== "object" ||
    Object.entries(input).some(
      ([field, value]) => !fields.has(field) || (value !== null && typeof value !== "string"),
    )
  ) {
    return err({ code: "billing_change_not_allowed" });
  }
  const { planId } = input as { planId?: string | null };
  return routeName === "attach" && planId && isSalesLedPlan(planId)
    ? err({ code: "enterprise_needs_contract" })
    : ok(undefined);
}

export type AutumnRouteNameError =
  | {
      code: "autumn_route_outside_prefix";
      pathname: string;
      pathPrefix: string;
    }
  | {
      code: "autumn_route_name_missing";
      pathname: string;
      pathPrefix: string;
    };

export function getAutumnRouteNameFromPath(
  pathname: string,
  pathPrefix = "/api/autumn",
): Result<string, AutumnRouteNameError> {
  if (!pathname.startsWith(pathPrefix)) {
    return err({ code: "autumn_route_outside_prefix", pathname, pathPrefix });
  }

  const suffix = pathname.slice(pathPrefix.length).replace(/^\/+/, "");
  if (!suffix) {
    return err({ code: "autumn_route_name_missing", pathname, pathPrefix });
  }

  return ok(suffix.split("/")[0] ?? suffix);
}
