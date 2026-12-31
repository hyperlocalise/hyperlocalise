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

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const { resolveApiAuthContextFromSessionMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

const { autumnHandlerMock, autumnRequestHandlerMock } = vi.hoisted(() => {
  const autumnRequestHandlerMock = vi.fn(
    async (
      _c: { get: (key: string) => unknown },
      identity: {
        customerId?: string;
        customerData?: { name?: string; email?: string };
      } | null,
    ) =>
      new Response(JSON.stringify({ identity }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );

  const autumnHandlerMock = vi.fn(
    ({
      identify,
    }: {
      identify: (c: { get: (key: string) => unknown }) => {
        customerId?: string;
        customerData?: { name?: string; email?: string };
      } | null;
    }) => {
      return async (c: { get: (key: string) => unknown }) => {
        const identity = identify(c);
        return autumnRequestHandlerMock(c, identity);
      };
    },
  );

  return { autumnHandlerMock, autumnRequestHandlerMock };
});

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("autumn-js/hono", () => ({
  autumnHandler: autumnHandlerMock,
}));

const { readHasContractMock } = vi.hoisted(() => ({
  readHasContractMock: vi.fn(async () => false),
}));

vi.mock("@/lib/billing/autumn-customer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/autumn-customer")>()),
  readHasContract: readHasContractMock,
}));

import { createApp } from "@/api/app";
import type { WorkosAuthIdentity } from "@/api/auth/workos";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { ORGANIZATION_SLUG_HEADER } from "@/lib/billing/autumn-public-config";
import { db } from "@/lib/database/client";

const app = createApp();
const fixture = createAuthTestFixture();

async function postAutumnRoute(
  routeName: string,
  headers: Record<string, string> = {},
  body: unknown = {},
) {
  return app.request(`http://localhost/api/autumn/${routeName}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  resolveApiAuthContextFromSessionMock.mockClear();
  autumnRequestHandlerMock.mockClear();
  await fixture.cleanup();
});

describe("autumnRoutes", () => {
  it("returns unauthorized without a session cookie", async () => {
    const response = await postAutumnRoute("getOrCreateCustomer", {
      [ORGANIZATION_SLUG_HEADER]: "missing-org",
    });

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      error: "unauthorized",
    });
  });

  it("forbids billing routes for members without billing access", async () => {
    const identity = fixture.createWorkosIdentityWithRole("member");
    const headers = await fixture.authHeadersFor(identity);

    const response = await postAutumnRoute("openCustomerPortal", {
      cookie: headers.cookie,
      [ORGANIZATION_SLUG_HEADER]: identity.organization.slug ?? "missing-slug",
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: "billing_read_forbidden",
    });
    expect(autumnRequestHandlerMock).not.toHaveBeenCalled();
  });

  it("allows admins to reach Autumn write routes", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);

    const response = await postAutumnRoute("openCustomerPortal", {
      cookie: headers.cookie,
      [ORGANIZATION_SLUG_HEADER]: identity.organization.slug ?? "missing-slug",
    });

    expect(response.status).toBe(200);
    expect(autumnRequestHandlerMock).toHaveBeenCalledTimes(1);
  });

  it("passes on only what the web app sends", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const { cookie } = await fixture.authHeadersFor(identity);
    const headers = { cookie, [ORGANIZATION_SLUG_HEADER]: identity.organization.slug ?? "" };

    for (const route of ["getOrCreateCustomer", "attach"]) {
      const response = await postAutumnRoute(route, headers, { planId: "growth", note: "x" });
      expect(response.status, route).toBe(400);
      await expect(response.json()).resolves.toMatchObject({ error: "billing_change_not_allowed" });
    }
    const enterprise = await postAutumnRoute("attach", headers, { planId: "enterprise" });
    expect(enterprise.status).toBe(400);
    await expect(enterprise.json()).resolves.toMatchObject({ error: "enterprise_needs_contract" });
    expect(autumnRequestHandlerMock).not.toHaveBeenCalled();

    expect((await postAutumnRoute("attach", headers, { planId: "growth" })).status).toBe(200);
    expect(autumnRequestHandlerMock).toHaveBeenCalledTimes(1);
  });

  it("doesn't change the plan of a workspace with a contract, or when it can't tell", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const { cookie } = await fixture.authHeadersFor(identity);
    const headers = { cookie, [ORGANIZATION_SLUG_HEADER]: identity.organization.slug ?? "" };

    readHasContractMock.mockResolvedValueOnce(true);
    const refused = await postAutumnRoute("attach", headers, { planId: "growth" });
    expect(refused.status).toBe(400);
    await expect(refused.json()).resolves.toMatchObject({ error: "enterprise_needs_contract" });

    // The plan before a contract that starts later.
    readHasContractMock.mockResolvedValueOnce(true);
    const restored = await postAutumnRoute("updateSubscription", headers, {
      planId: "growth",
      cancelAction: "uncancel",
    });
    expect(restored.status).toBe(400);

    readHasContractMock.mockRejectedValueOnce(new Error("no answer"));
    expect((await postAutumnRoute("attach", headers, { planId: "growth" })).status).toBe(503);
    expect(autumnRequestHandlerMock).not.toHaveBeenCalled();
  });

  it("trims what the web app has no use for from the answer", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const { cookie } = await fixture.authHeadersFor(identity);
    const unused = { defaultMarkup: 1, modelMarkups: { m: {} }, providerMarkups: null };
    autumnRequestHandlerMock.mockResolvedValueOnce(
      Response.json({
        balances: { ai_tokens: { remaining: 2, feature: { id: "ai_tokens", ...unused } } },
        list: [{ items: [{ featureId: "ai_tokens", featureOverride: { markups: unused } }] }],
      }),
    );

    const response = await postAutumnRoute("getOrCreateCustomer", {
      cookie,
      [ORGANIZATION_SLUG_HEADER]: identity.organization.slug ?? "",
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      balances: { ai_tokens: { remaining: 2, feature: { id: "ai_tokens" } } },
      list: [{ items: [{ featureId: "ai_tokens" }] }],
    });
  });

  it("scopes Autumn identity to the active organization from the slug header", async () => {
    const primaryIdentity = fixture.createWorkosIdentity();
    const secondaryIdentity = {
      ...fixture.createWorkosIdentityForOrganization(
        {
          workosOrganizationId: `org_${crypto.randomUUID()}`,
          name: "Secondary Workspace",
          slug: `secondary-${crypto.randomUUID()}`,
        },
        "admin",
      ),
      user: primaryIdentity.user,
      membership: {
        workosMembershipId: `${primaryIdentity.membership.workosMembershipId}-secondary`,
        role: "admin",
      },
    } satisfies WorkosAuthIdentity;

    const { cookie, organizations } = await fixture.authHeadersForOrganizations([
      primaryIdentity,
      secondaryIdentity,
    ]);
    const secondaryOrganization = organizations[1]!;

    const response = await postAutumnRoute("getOrCreateCustomer", {
      cookie,
      [ORGANIZATION_SLUG_HEADER]: secondaryOrganization.slug ?? "missing-slug",
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      identity: {
        customerId: secondaryOrganization.localOrganizationId,
        customerData: {
          name: "Secondary Workspace",
        },
      },
    });
  });
});
