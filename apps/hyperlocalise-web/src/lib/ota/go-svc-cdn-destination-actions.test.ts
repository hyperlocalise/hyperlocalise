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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  createCdnDestination: vi.fn(),
  updateCdnDestination: vi.fn(),
  testCdnDestination: vi.fn(),
  enqueueConfigurationActivity: vi.fn(async () => undefined),
}));

vi.mock("@/lib/ota/destinations", () => ({
  createCdnDestination: mocks.createCdnDestination,
  updateCdnDestination: mocks.updateCdnDestination,
  testCdnDestination: mocks.testCdnDestination,
}));

vi.mock("@/lib/activity-log/configuration-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/configuration-events")>()),
  enqueueConfigurationActivity: mocks.enqueueConfigurationActivity,
}));

import { err, ok } from "@/lib/primitives/result/results";

import { runGoSvcCdnDestinationAction } from "./go-svc-cdn-destination-actions";

const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const DESTINATION = "33333333-3333-4333-8333-333333333333";
const now = new Date("2026-12-09T00:00:00.000Z");

const summary = {
  id: DESTINATION,
  name: "Prod",
  bucket: "my-bucket",
  region: "us-east-1",
  endpoint: null,
  publicBaseUrl: "https://cdn.example.com",
  usePathStyle: false,
  maskedSecretSuffix: "MPLE",
  validationStatus: "valid",
  validationMessage: null,
  lastValidatedAt: now,
  createdAt: now,
  updatedAt: now,
};

const createBody = {
  name: "Prod",
  bucket: "my-bucket",
  region: "us-east-1",
  publicBaseUrl: "https://cdn.example.com",
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
};

describe("runGoSvcCdnDestinationAction", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("needs the organization and user go-svc resolved", async () => {
    const result = await runGoSvcCdnDestinationAction("create_cdn_destination", {
      body: createBody,
    });
    expect(result.status).toBe(400);
    expect(result.body.error).toBe("invalid_request_body");
    expect(mocks.createCdnDestination).not.toHaveBeenCalled();
  });

  it("creates a destination for the payload's organization and logs it", async () => {
    mocks.createCdnDestination.mockResolvedValue(ok(summary));
    const result = await runGoSvcCdnDestinationAction("create_cdn_destination", {
      organizationId: ORG,
      userId: USER,
      body: { ...createBody, organizationId: "spoofed" },
    });
    expect(result.status).toBe(201);
    expect(result.body).toEqual({
      result: {
        destination: expect.objectContaining({
          id: DESTINATION,
          lastValidatedAt: now.toISOString(),
          maskedSecretSuffix: "MPLE",
        }),
      },
    });
    expect(mocks.createCdnDestination).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: ORG, actorUserId: USER, bucket: "my-bucket" }),
    );
    expect(mocks.enqueueConfigurationActivity).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "cdn_destination_created", targetId: DESTINATION }),
    );
  });

  it("refuses a body the route schema refuses", async () => {
    const result = await runGoSvcCdnDestinationAction("create_cdn_destination", {
      organizationId: ORG,
      userId: USER,
      body: { ...createBody, accessKeyId: "short" },
    });
    expect(result.status).toBe(400);
    expect(result.body.error).toBe("invalid_cdn_destination_payload");
    expect(result.body.details).toBeDefined();
  });

  it("maps writer errors to the Hono route's status and message", async () => {
    mocks.updateCdnDestination.mockResolvedValue(
      err({ code: "destination_probe_failed", message: "denied", reason: "access_denied" }),
    );
    const result = await runGoSvcCdnDestinationAction("update_cdn_destination", {
      organizationId: ORG,
      userId: USER,
      destinationId: DESTINATION,
      body: { name: "Renamed" },
    });
    expect(result).toEqual({
      status: 503,
      body: {
        error: "destination_probe_failed",
        message: "Could not access the S3 bucket with these credentials.",
        details: { reason: "access_denied" },
      },
    });
    expect(mocks.enqueueConfigurationActivity).not.toHaveBeenCalled();
  });

  it("records the changed fields on update", async () => {
    mocks.updateCdnDestination.mockResolvedValue(ok(summary));
    const result = await runGoSvcCdnDestinationAction("update_cdn_destination", {
      organizationId: ORG,
      userId: USER,
      destinationId: DESTINATION,
      body: { usePathStyle: true, name: "Prod" },
    });
    expect(result.status).toBe(200);
    expect(mocks.enqueueConfigurationActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "cdn_destination_updated",
        payload: { changedFields: ["name", "usePathStyle"], name: "Prod", resourceId: DESTINATION },
      }),
    );
  });

  it("tests a saved destination without logging a change", async () => {
    mocks.testCdnDestination.mockResolvedValue(ok(summary));
    const result = await runGoSvcCdnDestinationAction("test_cdn_destination", {
      organizationId: ORG,
      userId: USER,
      destinationId: DESTINATION,
    });
    expect(result.status).toBe(200);
    expect(mocks.testCdnDestination).toHaveBeenCalledWith({
      organizationId: ORG,
      destinationId: DESTINATION,
    });
    expect(mocks.enqueueConfigurationActivity).not.toHaveBeenCalled();
  });

  it("treats a malformed destination id as not found", async () => {
    const result = await runGoSvcCdnDestinationAction("update_cdn_destination", {
      organizationId: ORG,
      userId: USER,
      destinationId: "nope",
      body: { name: "x" },
    });
    expect(result.status).toBe(404);
    expect(mocks.updateCdnDestination).not.toHaveBeenCalled();
  });

  it("refuses an unknown action", async () => {
    const result = await runGoSvcCdnDestinationAction("delete_cdn_destination", {
      organizationId: ORG,
      userId: USER,
    });
    expect(result.status).toBe(400);
    expect(result.body.error).toBe("unknown_cdn_destination_action");
  });
});
