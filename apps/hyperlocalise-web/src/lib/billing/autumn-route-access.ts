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
import { z } from "zod";

import { err, ok, type Result } from "@/lib/primitives/result/results";

/** Autumn handler route names that mutate billing state (admin-only). */
export const AUTUMN_BILLING_WRITE_ROUTE_NAMES = new Set([
  "attach",
  "updateSubscription",
  "multiAttach",
  "setupPayment",
  "openCustomerPortal",
]);

const noInput = z.strictObject({});

/**
 * What the web app sends on each route. Autumn takes more on most of them, and has more routes. Add a
 * field or a route here when the web app starts to use it.
 */
const ROUTE_INPUTS = new Map<string, z.ZodType>([
  [
    "getOrCreateCustomer",
    z.strictObject({
      errorOnNotFound: z.boolean().optional(),
      expand: z.array(z.enum(["invoices"])).optional(),
    }),
  ],
  ["listPlans", noInput],
  ["attach", z.strictObject({ planId: z.string(), successUrl: z.string().optional() })],
  [
    "updateSubscription",
    z.strictObject({
      planId: z.string(),
      cancelAction: z.enum(["cancel_end_of_cycle", "uncancel"]),
    }),
  ],
  ["openCustomerPortal", z.strictObject({ returnUrl: z.string().optional() })],
]);

/** Checks a request from the web app before it goes to Autumn. No body is the same as an empty one. */
export function checkAutumnRequest(
  routeName: string,
  body: unknown,
): Result<void, { code: "billing_change_not_allowed" }> {
  const input = body ?? {};
  // No route takes this key, and the schemas do not report it.
  const hidden = typeof input === "object" && Object.hasOwn(input, "__proto__");
  return !hidden && ROUTE_INPUTS.get(routeName)?.safeParse(input).success
    ? ok(undefined)
    : err({ code: "billing_change_not_allowed" });
}

/** Settings in Autumn's answers that the web app has no use for. */
const UNUSED_ANSWER_FIELDS = new Set([
  "defaultMarkup",
  "featureOverride",
  "modelMarkups",
  "providerMarkups",
]);

/** An answer from Autumn as the browser gets it. */
export function trimAutumnAnswer(json: string): string {
  return JSON.stringify(
    JSON.parse(json, (key, value) => (UNUSED_ANSWER_FIELDS.has(key) ? undefined : value)),
  );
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
