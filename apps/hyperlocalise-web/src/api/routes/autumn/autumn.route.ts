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
import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { ResolvedIdentity } from "autumn-js/backend";
import { autumnHandler } from "autumn-js/hono";

import {
  badRequestResponse,
  forbiddenResponse,
  serviceUnavailableResponse,
} from "@/api/response.schema";
import { hasCapability } from "@/api/auth/policy";
import { createWorkosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import {
  AUTUMN_API_PATH_PREFIX,
  getAutumnApiUrl,
  getAutumnSecretKey,
  ORGANIZATION_SLUG_HEADER,
} from "@/lib/billing/autumn-config";
import { readHasContract, resolveAutumnCustomerIdentity } from "@/lib/billing/autumn-customer";
import {
  AUTUMN_BILLING_WRITE_ROUTE_NAMES,
  checkAutumnRequest,
  getAutumnRouteNameFromPath,
  PLAN_CHANGE_ROUTE_NAMES,
  trimAutumnAnswer,
} from "@/lib/billing/autumn-route-access";
import { isErr } from "@/lib/primitives/result/results";

const requireBillingReadMiddleware = createMiddleware<{ Variables: AuthVariables }>(
  async (c, next) => {
    const auth = c.get("auth");
    if (!hasCapability(auth.membership.role, "billing:read")) {
      return forbiddenResponse(
        c,
        "billing_read_forbidden",
        "Billing settings require workspace admin access",
      );
    }

    await next();
  },
);

const requireBillingWriteForRouteMiddleware = createMiddleware<{ Variables: AuthVariables }>(
  async (c, next) => {
    const routeName = getAutumnRouteNameFromPath(new URL(c.req.url).pathname);
    if (!isErr(routeName) && AUTUMN_BILLING_WRITE_ROUTE_NAMES.has(routeName.value)) {
      const auth = c.get("auth");
      if (!hasCapability(auth.membership.role, "billing:write")) {
        return forbiddenResponse(
          c,
          "billing_write_forbidden",
          "Only workspace admins can change plans or open the billing portal",
        );
      }
    }

    await next();
  },
);

const enterpriseNeedsContractResponse = (c: Context) =>
  badRequestResponse(
    c,
    "enterprise_needs_contract",
    "Contact us to set up, change or end an Enterprise contract",
  );

/** The web app can only ask Autumn for what it uses. */
const requireKnownRequestMiddleware = createMiddleware<{ Variables: AuthVariables }>(
  async (c, next) => {
    const routeName = getAutumnRouteNameFromPath(new URL(c.req.url).pathname);
    const text = await c.req.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      return badRequestResponse(c, "invalid_billing_payload", "Invalid billing payload");
    }
    const allowed = checkAutumnRequest(isErr(routeName) ? "" : routeName.value, body);
    if (isErr(allowed)) {
      return allowed.error.code === "enterprise_needs_contract"
        ? enterpriseNeedsContractResponse(c)
        : badRequestResponse(c, "billing_change_not_allowed", "This change can't be made here");
    }

    await next();
  },
);

/** The browser gets only what the web app uses. */
const trimAnswerMiddleware = createMiddleware(async (c, next) => {
  await next();
  const text = await c.res.text();
  const { status, headers } = c.res;
  c.res = undefined;
  c.res = new Response(text ? trimAutumnAnswer(text) : null, { status, headers });
  c.res.headers.delete("content-length");
});

type AutumnVariables = AuthVariables & {
  autumnCustomerIdentity: ResolvedIdentity;
};

const requireBillableWorkspaceMiddleware = createMiddleware<{ Variables: AutumnVariables }>(
  async (c, next) => {
    const identity = resolveAutumnCustomerIdentity(c.get("auth"));
    if (isErr(identity)) {
      return forbiddenResponse(
        c,
        identity.error.code,
        "Billing is not available for this workspace",
      );
    }

    c.set("autumnCustomerIdentity", identity.value);
    await next();
  },
);

/** Choosing another plan, or keeping the one before the contract, could end the contract. */
const refusePlanChangeUnderContractMiddleware = (secretKey: string | undefined) =>
  createMiddleware<{ Variables: AutumnVariables }>(async (c, next) => {
    const routeName = getAutumnRouteNameFromPath(new URL(c.req.url).pathname);
    if (!isErr(routeName) && PLAN_CHANGE_ROUTE_NAMES.has(routeName.value)) {
      let hasContract: boolean;
      try {
        hasContract = await readHasContract(c.get("autumnCustomerIdentity"), secretKey);
      } catch {
        return serviceUnavailableResponse(c, "billing_unavailable", "Billing is unavailable");
      }
      if (hasContract) return enterpriseNeedsContractResponse(c);
    }
    await next();
  });

export function createAutumnRoutes() {
  const secretKey = getAutumnSecretKey();

  return new Hono<{ Variables: AutumnVariables }>()
    .use("*", createWorkosAuthMiddleware())
    .use("*", requireBillingReadMiddleware)
    .use("*", requireBillingWriteForRouteMiddleware)
    .use("*", requireKnownRequestMiddleware)
    .use("*", requireBillableWorkspaceMiddleware)
    .use("*", refusePlanChangeUnderContractMiddleware(secretKey))
    .use("*", trimAnswerMiddleware)
    .use(
      "*",
      autumnHandler({
        secretKey,
        autumnURL: getAutumnApiUrl(),
        pathPrefix: AUTUMN_API_PATH_PREFIX,
        identify: (c) => c.get("autumnCustomerIdentity"),
      }),
    );
}

export { ORGANIZATION_SLUG_HEADER };
