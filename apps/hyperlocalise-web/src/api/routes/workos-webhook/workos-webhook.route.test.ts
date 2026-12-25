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

import { createHmac } from "node:crypto";

import { NotFoundException } from "@workos-inc/node";
import { testClient } from "hono/testing";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import {
  promoteInvitedPlaceholderUser,
  removePendingOrganizationMembershipForInvite,
  revokeOrganizationMembershipAccess,
  syncWorkosIdentity,
  syncWorkosUser,
} from "@/api/auth/workos-sync";
import { env } from "@/lib/env";
import { sendOnboardingWelcomeEmail } from "@/lib/onboarding/onboarding-welcome-email-service";

const secret = env.WORKOS_WEBHOOK_SECRET ?? "test-workos-webhook-secret";

function sign(body: string, timestamp?: number) {
  const ts = timestamp ?? Math.floor(Date.now() / 1000);
  const digest = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");

  return `t=${ts},v1=${digest}`;
}

const mocks = vi.hoisted(() => ({ getMembership: vi.fn() }));

vi.mock("@/lib/workos/server-client", () => ({
  getWorkosServerClient: () => ({
    userManagement: { getOrganizationMembership: mocks.getMembership },
  }),
}));

vi.mock("@/api/auth/workos-sync", () => ({
  promoteInvitedPlaceholderUser: vi.fn().mockResolvedValue(false),
  syncWorkosUser: vi.fn().mockResolvedValue({
    id: "local-user-123",
    workosUserId: "user_123",
    email: "dev@example.com",
  }),
  syncWorkosOrganization: vi.fn().mockResolvedValue(undefined),
  syncWorkosIdentity: vi.fn().mockResolvedValue(undefined),
  removePendingOrganizationMembershipForInvite: vi.fn().mockResolvedValue(1),
  revokeOrganizationMembershipAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/onboarding/onboarding-welcome-email-service", () => ({
  sendOnboardingWelcomeEmail: vi.fn().mockResolvedValue({
    ok: true,
    skipped: false,
    resendId: "email_1",
  }),
}));

vi.mock("@/lib/database/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/database/client")>();

  return {
    ...actual,
    db: {
      transaction: (run: (tx: unknown) => unknown) => run({}),
      select: () => ({
        from: () => ({ where: () => ({ limit: async () => [{ email: "dev@example.com" }] }) }),
      }),
    },
  };
});

describe("workosWebhookRoutes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 for invalid signature", async () => {
    const client = testClient<AppType>(app);

    const response = await client.api.webhooks.workos.$post(
      {
        json: {
          event: "user.created",
          data: {
            id: "user_123",
            email: "dev@example.com",
          },
        },
      },
      {
        headers: {
          "workos-signature": "t=1,v1=bad",
        },
      },
    );

    expect(response.status).toBe(401);
  });

  it("handles user.created event", async () => {
    const client = testClient<AppType>(app);

    const payload = JSON.stringify({
      event: "user.created",
      data: {
        id: "user_123",
        email: "dev@example.com",
        first_name: "Dev",
      },
    });

    const response = await client.api.webhooks.workos.$post(
      {
        json: JSON.parse(payload) as unknown as never,
      },
      {
        headers: {
          "workos-signature": sign(payload),
        },
      },
    );

    expect(response.status).toBe(200);
    expect(promoteInvitedPlaceholderUser).toHaveBeenCalledWith(expect.anything(), {
      email: "dev@example.com",
      workosUserId: "user_123",
    });
    expect(syncWorkosUser).toHaveBeenCalled();
    expect(sendOnboardingWelcomeEmail).toHaveBeenCalledWith({
      userId: "local-user-123",
      email: "dev@example.com",
      firstName: "Dev",
      database: expect.anything(),
    });
  });

  it("does not send a welcome email on user.updated", async () => {
    const client = testClient<AppType>(app);

    const payload = JSON.stringify({
      event: "user.updated",
      data: {
        id: "user_123",
        email: "dev@example.com",
        first_name: "Dev",
      },
    });

    const response = await client.api.webhooks.workos.$post(
      {
        json: JSON.parse(payload) as unknown as never,
      },
      {
        headers: {
          "workos-signature": sign(payload),
        },
      },
    );

    expect(response.status).toBe(200);
    expect(syncWorkosUser).toHaveBeenCalled();
    expect(sendOnboardingWelcomeEmail).not.toHaveBeenCalled();
  });

  it("removes pending local membership when an invitation is revoked", async () => {
    const client = testClient<AppType>(app);

    const payload = JSON.stringify({
      event: "invitation.revoked",
      data: {
        organization_id: "org_123",
        email: "revoked@example.com",
      },
    });

    const response = await client.api.webhooks.workos.$post(
      {
        json: JSON.parse(payload) as unknown as never,
      },
      {
        headers: {
          "workos-signature": sign(payload),
        },
      },
    );

    expect(response.status).toBe(200);
    expect(removePendingOrganizationMembershipForInvite).toHaveBeenCalledWith(expect.anything(), {
      workosOrganizationId: "org_123",
      email: "revoked@example.com",
      recordActivity: true,
    });
  });

  it("revokes local access for organization_membership.deleted", async () => {
    const client = testClient<AppType>(app);

    const payload = JSON.stringify({
      event: "organization_membership.deleted",
      data: {
        id: "membership_123",
        organization_id: "org_123",
        user_id: "user_123",
      },
    });

    const response = await client.api.webhooks.workos.$post(
      {
        json: JSON.parse(payload) as unknown as never,
      },
      {
        headers: {
          "workos-signature": sign(payload),
        },
      },
    );

    expect(response.status).toBe(200);
    expect(revokeOrganizationMembershipAccess).toHaveBeenCalledWith(expect.anything(), {
      workosMembershipId: "membership_123",
      workosOrganizationId: "org_123",
      workosUserId: "user_123",
      actor: { type: "system", id: "workos_webhook" },
      activityLogEvents: expect.any(Array),
    });
  });

  describe("organization_membership.updated", () => {
    const sendUpdate = (status: string) => {
      const payload = JSON.stringify({
        event: "organization_membership.updated",
        data: {
          id: "membership_123",
          organization_id: "org_123",
          user_id: "user_123",
          role: { slug: "member" },
          status,
        },
      });
      return testClient<AppType>(app).api.webhooks.workos.$post(
        { json: JSON.parse(payload) as unknown as never },
        { headers: { "workos-signature": sign(payload) } },
      );
    };
    const missing = new NotFoundException({
      path: "/user_management/organization_memberships/membership_123",
      requestID: "req_1",
      message: "missing",
    });

    it("revokes local access when the company's directory deactivated the person", async () => {
      mocks.getMembership.mockResolvedValue({ status: "inactive" });

      expect((await sendUpdate("inactive")).status).toBe(200);
      expect(revokeOrganizationMembershipAccess).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          workosMembershipId: "membership_123",
          workosOrganizationId: "org_123",
          workosUserId: "user_123",
        }),
      );
      expect(syncWorkosIdentity).not.toHaveBeenCalled();
    });

    it("goes by the status now, not by a late event", async () => {
      mocks.getMembership.mockResolvedValue({ status: "active" });
      await sendUpdate("inactive");
      expect(revokeOrganizationMembershipAccess).not.toHaveBeenCalled();
      expect(syncWorkosIdentity).toHaveBeenCalledTimes(1);

      mocks.getMembership.mockResolvedValue({ status: "inactive" });
      await sendUpdate("active");
      expect(revokeOrganizationMembershipAccess).toHaveBeenCalledTimes(1);
    });

    it("revokes when the deactivated membership is gone", async () => {
      mocks.getMembership.mockRejectedValue(missing);
      await sendUpdate("inactive");
      expect(revokeOrganizationMembershipAccess).toHaveBeenCalledTimes(1);
    });

    it("fails, so that WorkOS sends it again, when a deactivation can't be checked", async () => {
      mocks.getMembership.mockRejectedValue(new Error("timeout"));
      expect((await sendUpdate("inactive")).status).toBe(500);
      expect(revokeOrganizationMembershipAccess).not.toHaveBeenCalled();
    });

    it("changes nothing for a pending membership", async () => {
      mocks.getMembership.mockResolvedValue({ status: "pending" });
      expect((await sendUpdate("pending")).status).toBe(200);
      expect(revokeOrganizationMembershipAccess).not.toHaveBeenCalled();
      expect(syncWorkosIdentity).not.toHaveBeenCalled();
    });
  });
});
