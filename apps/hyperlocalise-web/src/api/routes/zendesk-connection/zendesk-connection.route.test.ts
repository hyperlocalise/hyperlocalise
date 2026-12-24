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

import { testClient } from "hono/testing";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

// Activity events go to SQS; keep route tests off the network.
vi.mock("@/lib/activity-log/integration-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/integration-events")>()),
  enqueueIntegrationConnectedActivity: vi.fn(async () => undefined),
  enqueueIntegrationCredentialRotatedActivity: vi.fn(async () => undefined),
  enqueueIntegrationDisconnectedActivity: vi.fn(async () => undefined),
}));

const mocks = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  getLocales: vi.fn(),
  listAllItems: vi.fn(),
  settings: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: mocks.resolveApiAuthContextFromSessionMock,
}));

vi.mock("@/lib/zendesk/client", () => ({
  ZendeskHelpCenterClient: class {
    constructor(settings: unknown) {
      mocks.settings(settings);
    }
    getLocales = mocks.getLocales;
    listAllItems = mocks.listAllItems;
  },
}));

import { createApp } from "@/api/app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { AppType } from "@/api/typed-app";
import { db } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";

const client = testClient<AppType>(createApp());
const fixture = createAuthTestFixture();
const api = client.api.orgs[":organizationSlug"]["zendesk-connections"];

const payload = {
  displayName: "Acme Help",
  subdomain: "https://Acme.zendesk.com/hc",
  clientId: "hyperlocalise",
  clientSecret: "secret-abcd",
};
const refused = err({
  code: "zendesk_invalid_credentials",
  status: 401,
  message: "Client authentication failed",
  operation: "signIn",
});

async function signIn(role: "admin" | "member") {
  const identity = fixture.createWorkosIdentityWithRole(role);
  const headers = await fixture.authHeadersFor(identity);
  const organizationSlug = identity.organization.slug ?? "missing-slug";
  return { param: { organizationSlug }, options: { headers } };
}

async function connect({ param, options }: Awaited<ReturnType<typeof signIn>>) {
  const response = await api.$post({ param, json: payload }, options);
  expect(response.status).toBe(201);
  return ((await response.json()) as { zendeskConnection: { id: string } }).zendeskConnection;
}

describe("zendeskConnectionRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    mocks.getLocales.mockResolvedValue(ok({ locales: ["en-us", "fr"], defaultLocale: "en-us" }));
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("saves a connection that works, and never answers with its secret", async () => {
    const admin = await signIn("admin");
    const connection = await connect(admin);
    expect(connection).toMatchObject({
      displayName: "Acme Help",
      subdomain: "acme",
      helpCenterSubdomain: "acme",
      maskedSecretSuffix: expect.stringContaining("abcd"),
    });
    const listed = await api.$get({ param: admin.param }, admin.options);
    const body = await listed.text();
    expect(JSON.parse(body)).toEqual({ zendeskConnections: [connection] });
    expect(body).not.toContain("secret-abcd");

    const again = await api.$post({ param: admin.param, json: payload }, admin.options);
    expect(again.status).toBe(409);
    const brand = await api.$post(
      { param: admin.param, json: { ...payload, helpCenterSubdomain: "acme-shop" } },
      admin.options,
    );
    expect(brand.status).toBe(201);
  });

  it("saves nothing when Zendesk refuses the client or the subdomain is not Zendesk's", async () => {
    const admin = await signIn("admin");
    const elsewhere = await api.$post(
      { param: admin.param, json: { ...payload, subdomain: "https://evil.test" } },
      admin.options,
    );
    expect(elsewhere.status).toBe(400);
    expect(mocks.settings).not.toHaveBeenCalled();

    mocks.getLocales.mockResolvedValue(refused);
    const response = await api.$post({ param: admin.param, json: payload }, admin.options);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "zendesk_invalid_credentials" });
    const listed = await api.$get({ param: admin.param }, admin.options);
    await expect(listed.json()).resolves.toEqual({ zendeskConnections: [] });
  });

  it("checks new credentials against the saved help center before it keeps them", async () => {
    const admin = await signIn("admin");
    const { id: connectionId } = await connect(admin);
    const param = { ...admin.param, connectionId };
    const credentials = { clientId: "second", clientSecret: "secret-efgh" };

    mocks.getLocales.mockResolvedValue(refused);
    const wrong = await api[":connectionId"].$patch(
      { param, json: { credentials } },
      admin.options,
    );
    expect(wrong.status).toBe(400);
    mocks.getLocales.mockResolvedValue(ok({ locales: [], defaultLocale: "en-us" }));
    const right = await api[":connectionId"].$patch(
      { param, json: { credentials } },
      admin.options,
    );
    expect(right.status).toBe(200);
    await expect(right.json()).resolves.toMatchObject({
      zendeskConnection: { displayName: "Acme Help", clientId: "second" },
    });
    expect(mocks.settings).toHaveBeenLastCalledWith({
      subdomain: "acme",
      helpCenterSubdomain: "acme",
      ...credentials,
    });
  });

  it("lists the sections with their categories, signed in with the saved secret", async () => {
    const admin = await signIn("admin");
    const { id: connectionId } = await connect(admin);
    mocks.listAllItems.mockImplementation(async ({ kind }: { kind: string }) =>
      ok(
        kind === "category"
          ? [{ id: "1", title: "Shopping", parentId: null }]
          : [{ id: "11", title: "Orders", parentId: "1" }],
      ),
    );
    const response = await api[":connectionId"]["help-center"].$get(
      { param: { ...admin.param, connectionId } },
      admin.options,
    );
    await expect(response.json()).resolves.toEqual({
      zendeskHelpCenter: {
        locales: ["en-us", "fr"],
        defaultLocale: "en-us",
        sections: [{ id: "11", name: "Orders", categoryName: "Shopping" }],
      },
    });
    expect(mocks.settings).toHaveBeenLastCalledWith(
      expect.objectContaining({ clientSecret: "secret-abcd" }),
    );
  });

  it("does not reach another workspace's connection", async () => {
    const { id: connectionId } = await connect(await signIn("admin"));
    const other = await signIn("admin");
    const param = { ...other.param, connectionId };
    const statuses = [
      await api[":connectionId"].$patch({ param, json: { displayName: "Mine" } }, other.options),
      await api[":connectionId"]["help-center"].$get({ param }, other.options),
      await api[":connectionId"].$delete({ param }, other.options),
    ].map((response) => response.status);
    expect(statuses).toEqual([404, 404, 404]);
  });

  it("removes a connection", async () => {
    const admin = await signIn("admin");
    const { id: connectionId } = await connect(admin);
    const param = { ...admin.param, connectionId };
    expect((await api[":connectionId"].$delete({ param }, admin.options)).status).toBe(204);
    expect((await api[":connectionId"].$delete({ param }, admin.options)).status).toBe(404);
  });

  it("lets members change nothing", async () => {
    const member = await signIn("member");
    const response = await api.$post({ param: member.param, json: payload }, member.options);
    expect(response.status).toBe(403);
    expect(mocks.settings).not.toHaveBeenCalled();
  });
});
