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

import { eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { resolveApiAuthContextFromSessionMock, attemptWebhookDeliveryMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  attemptWebhookDeliveryMock: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return { ...actual, resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock };
});

// The real one sends an HTTP request to the endpoint.
vi.mock("@/lib/outbound-webhooks/webhook-deliveries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/outbound-webhooks/webhook-deliveries")>()),
  attemptWebhookDelivery: attemptWebhookDeliveryMock,
}));

import { app } from "@/api/app";
import type { WorkosAuthIdentity } from "@/api/auth/workos";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { mintWebhookSigningSecret } from "@/lib/outbound-webhooks/webhook-signing";
import { isErr } from "@/lib/primitives/result/results";

const client = testClient<AppType>(app);
const fixture = createAuthTestFixture();
const sendTest = client.api.orgs[":organizationSlug"]["webhook-endpoints"][":endpointId"].test;

async function insertEndpoint(identity: WorkosAuthIdentity) {
  // Signing in is what creates the organization row.
  await fixture.authHeadersFor(identity);
  const [organization] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(
      eq(schema.organizations.workosOrganizationId, identity.organization.workosOrganizationId),
    );
  const minted = mintWebhookSigningSecret();
  if (!organization || isErr(minted)) {
    throw new Error("expected an organization and a signing secret");
  }
  const [endpoint] = await db
    .insert(schema.webhookEndpoints)
    .values({
      organizationId: organization.id,
      url: "https://hooks.example.com/in",
      eventTypes: [],
      secret: minted.value.encrypted,
    })
    .returning({ id: schema.webhookEndpoints.id });
  return endpoint!.id;
}

async function postTest(identity: WorkosAuthIdentity, endpointId: string) {
  return sendTest.$post(
    { param: { organizationSlug: identity.organization.slug ?? "missing-slug", endpointId } },
    { headers: await fixture.authHeadersFor(identity) },
  );
}

describe("webhookEndpointRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    attemptWebhookDeliveryMock.mockImplementation(async ({ delivery }) => {
      await db
        .update(schema.webhookDeliveries)
        .set({ status: "succeeded", attemptCount: 1, lastResponseStatus: 204 })
        .where(eq(schema.webhookDeliveries.id, delivery.id));
    });
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("sends a test event and reports the result", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const endpointId = await insertEndpoint(admin);

    const response = await postTest(admin, endpointId);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      webhookDelivery: {
        eventId: null,
        eventType: "webhook.test",
        status: "succeeded",
        lastResponseStatus: 204,
      },
    });
    expect(attemptWebhookDeliveryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: expect.objectContaining({ id: endpointId }),
        test: true,
      }),
    );
  });

  it("forbids roles without API key access", async () => {
    const developer = fixture.createWorkosIdentityWithRole("developer");
    const endpointId = await insertEndpoint(developer);

    const response = await postTest(developer, endpointId);

    expect(response.status).toBe(403);
    expect(attemptWebhookDeliveryMock).not.toHaveBeenCalled();
  });

  it("hides another workspace's endpoints", async () => {
    const owner = fixture.createWorkosIdentityWithRole("admin");
    const endpointId = await insertEndpoint(owner);
    const outsider = fixture.createWorkosIdentityWithRole("admin");

    const response = await postTest(outsider, endpointId);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "webhook_endpoint_not_found" });
    expect(attemptWebhookDeliveryMock).not.toHaveBeenCalled();
  });

  it("answers not found for an endpoint id that is not a UUID", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const response = await postTest(admin, "not-a-uuid");
    expect(response.status).toBe(404);
  });
});
