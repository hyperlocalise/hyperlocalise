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
import { describe, expect, it, vi } from "vite-plus/test";

import { GoSvcRequest } from "./go-svc-request";
import { GoSvcSettingsApi } from "./go-svc-settings-api";

const BASE = "https://api.example.com/v1/orgs/acme";

function setup(body: unknown, status = 200) {
  const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
    status === 204 ? new Response(null, { status }) : Response.json(body, { status }),
  );
  const api = new GoSvcSettingsApi(
    new GoSvcRequest({ baseUrl: "https://api.example.com", getAccessToken: () => "token", fetch }),
  );
  const expectCall = (method: string, path: string, requestBody?: unknown) =>
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}${path}`,
      expect.objectContaining({
        method,
        body: requestBody === undefined ? undefined : JSON.stringify(requestBody),
      }),
    );
  return { api, expectCall };
}

describe("go-svc settings api: company sign-in", () => {
  it("reads the setup and asks for a setup page", async () => {
    const signIn = { available: true, domains: [], singleSignOn: [], userSync: [] };
    const read = setup({ signIn });
    await expect(read.api.getSignInSetup("acme")).resolves.toEqual(signIn);
    read.expectCall("GET", "/sign-in");

    const link = setup({ url: "https://setup.example.com" }, 201);
    await expect(link.api.createSignInPortalLink("acme", "user_sync")).resolves.toBe(
      "https://setup.example.com",
    );
    link.expectCall("POST", "/sign-in/portal-link", { step: "user_sync" });
  });
});

describe("go-svc settings api: webhook endpoints", () => {
  const webhookEndpoint = { id: "wh-1", url: "https://hooks.example.com/in" };

  it("lists endpoints", async () => {
    const { api, expectCall } = setup({ webhookEndpoints: [webhookEndpoint] });
    await expect(api.listWebhookEndpoints("acme")).resolves.toEqual([webhookEndpoint]);
    expectCall("GET", "/webhook-endpoints");
  });

  it("creates an endpoint", async () => {
    const { api, expectCall } = setup({ webhookEndpoint, secret: "shown-once" }, 201);
    const input = {
      url: "https://hooks.example.com/in",
      description: null,
      eventTypes: ["job.created" as const],
      projectId: null,
    };
    await expect(api.createWebhookEndpoint("acme", input)).resolves.toEqual({
      webhookEndpoint,
      secret: "shown-once",
    });
    expectCall("POST", "/webhook-endpoints", input);
  });

  it("updates an endpoint", async () => {
    const { api, expectCall } = setup({ webhookEndpoint });
    await expect(api.updateWebhookEndpoint("acme", "wh-1", { enabled: false })).resolves.toEqual(
      webhookEndpoint,
    );
    expectCall("PATCH", "/webhook-endpoints/wh-1", { enabled: false });
  });

  it("deletes an endpoint", async () => {
    const { api, expectCall } = setup(null, 204);
    await expect(api.deleteWebhookEndpoint("acme", "wh-1")).resolves.toBeUndefined();
    expectCall("DELETE", "/webhook-endpoints/wh-1");
  });

  it("rotates a secret with the default or a given grace period", async () => {
    const rotated = { secret: "shown-once", previousSecretExpiresAt: null };
    const { api, expectCall } = setup(rotated);
    await expect(api.rotateWebhookSecret("acme", "wh-1")).resolves.toEqual(rotated);
    expectCall("POST", "/webhook-endpoints/wh-1/rotate-secret", {});
    await api.rotateWebhookSecret("acme", "wh-1", { gracePeriodSeconds: 0 });
    expectCall("POST", "/webhook-endpoints/wh-1/rotate-secret", { gracePeriodSeconds: 0 });
  });

  it("lists and resends deliveries", async () => {
    const deliveries = setup({ webhookDeliveries: [{ id: "d-1" }] });
    await expect(deliveries.api.listWebhookDeliveries("acme", "wh-1")).resolves.toEqual([
      { id: "d-1" },
    ]);
    deliveries.expectCall("GET", "/webhook-endpoints/wh-1/deliveries");

    const resend = setup({ webhookDelivery: { id: "d-1", status: "pending" } }, 202);
    await expect(resend.api.redeliverWebhookDelivery("acme", "wh-1", "d-1")).resolves.toEqual({
      id: "d-1",
      status: "pending",
    });
    resend.expectCall("POST", "/webhook-endpoints/wh-1/deliveries/d-1/redeliver");
  });
});

describe("go-svc settings api: CDN destinations", () => {
  const destination = { id: "cdn-1", name: "Customer CDN" };

  it("lists destinations", async () => {
    const { api, expectCall } = setup({ destinations: [destination] });
    await expect(api.listCdnDestinations("acme")).resolves.toEqual([destination]);
    expectCall("GET", "/cdn-destinations");
  });

  it("creates a destination", async () => {
    const { api, expectCall } = setup({ destination }, 201);
    const input = {
      name: "Customer CDN",
      bucket: "acme-ota",
      region: "us-east-1",
      publicBaseUrl: "https://cdn.example.com",
      accessKeyId: "example-access-key",
      secretAccessKey: "example-secret-key",
    };
    await expect(api.createCdnDestination("acme", input)).resolves.toEqual(destination);
    expectCall("POST", "/cdn-destinations", input);
  });

  it("tests a saved destination", async () => {
    const { api, expectCall } = setup({ destination });
    await expect(api.testCdnDestination("acme", "cdn-1")).resolves.toEqual(destination);
    expectCall("POST", "/cdn-destinations/cdn-1/test");
  });

  it("deletes a destination and passes on the reason it cannot", async () => {
    const removed = setup(null, 204);
    await expect(removed.api.deleteCdnDestination("acme", "cdn-1")).resolves.toBeUndefined();
    removed.expectCall("DELETE", "/cdn-destinations/cdn-1");

    const inUse = setup({ error: "destination_in_use", message: "Move distributions first." }, 409);
    await expect(inUse.api.deleteCdnDestination("acme", "cdn-1")).rejects.toMatchObject({
      code: "destination_in_use",
      message: "Move distributions first.",
      status: 409,
    });
  });
});
