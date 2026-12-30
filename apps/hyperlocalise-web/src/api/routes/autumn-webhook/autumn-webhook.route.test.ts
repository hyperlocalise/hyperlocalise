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
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { generateWebhookSecret, signWebhookPayload } from "@/lib/outbound-webhooks/webhook-signing";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";

import { createAutumnWebhookRoutes } from "./autumn-webhook.route";

const { turnOffMock } = vi.hoisted(() => ({ turnOffMock: vi.fn() }));
vi.mock("@/lib/billing/auto-topup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/auto-topup")>()),
  turnOffAutoTopup: turnOffMock,
}));
vi.mock("@/lib/billing/autumn-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/autumn-config")>()),
  getAutumnSecretKey: () => "key",
}));

const fixture = createProjectTestFixture();
const secret = generateWebhookSecret();
const app = createAutumnWebhookRoutes({ secret });

afterEach(async () => {
  vi.restoreAllMocks();
  turnOffMock.mockReset();
  await fixture.cleanup();
});

async function setup() {
  const { identity, organization, user } = await fixture.createStoredProjectFixture();
  await fixture.createLocalWorkosIdentity(
    fixture.createWorkosIdentityForOrganization(identity.organization, "localization_manager"),
  );
  const send = vi
    .spyOn(issueNotificationEmailService, "scheduleImmediateDelivery")
    .mockResolvedValue(undefined);
  const notices = () =>
    db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.organizationId, organization.id));
  return { organizationId: organization.id, adminId: user.id, notices, send };
}

function deliver(
  event: unknown,
  { signWith = secret, secondsAgo = 0 }: { signWith?: string; secondsAgo?: number } = {},
) {
  const body = typeof event === "string" ? event : JSON.stringify(event);
  const messageId = `msg_${randomUUID()}`;
  const timestampSeconds = Math.floor(Date.now() / 1000) - secondsAgo;
  return app.request("/", {
    method: "POST",
    headers: {
      "svix-id": messageId,
      "svix-timestamp": String(timestampSeconds),
      "svix-signature": signWebhookPayload({ secret: signWith, messageId, timestampSeconds, body }),
    },
    body,
  });
}

const failed = (
  organizationId: string,
  reason: string,
  { at = "2027-01-15T10:00:00Z", featureId = "ai_tokens" } = {},
) => ({
  type: "billing.auto_topup_failed",
  id: "evt_1",
  occurred_at: Date.parse(at),
  data: { customer_id: organizationId, feature_id: featureId, reason, quantity: 20, balance: 1 },
});

describe("autumn webhook", () => {
  it("tells the admins once a day that the card was declined, by email too", async () => {
    const { organizationId, adminId, notices, send } = await setup();
    expect((await deliver(failed(organizationId, "charge_failed"))).status).toBe(200);
    expect((await deliver(failed(organizationId, "charge_failed"))).status).toBe(200);
    const rows = await notices();
    expect(rows).toMatchObject([
      {
        type: "auto_topup_failed",
        recipientUserId: adminId,
        payload: { errorCode: "payment_failed" },
        readAt: null,
      },
    ]);
    expect(send).toHaveBeenCalledWith([rows[0]!.id]);

    await deliver(failed(organizationId, "charge_failed", { at: "2027-01-16T10:00:00Z" }));
    expect(await notices()).toHaveLength(2);
  });

  it("tells of a reached monthly limit once a month", async () => {
    const { organizationId, notices } = await setup();
    await deliver(failed(organizationId, "purchase_limit_reached"));
    await deliver(failed(organizationId, "purchase_limit_reached", { at: "2027-01-16T10:00:00Z" }));
    expect(await notices()).toMatchObject([{ payload: { errorCode: "monthly_limit" } }]);
  });

  it("marks the notices read once a top-up works", async () => {
    const { organizationId, notices } = await setup();
    await deliver(failed(organizationId, "suspended_after_failures"));
    const succeed = (at: string) =>
      deliver({
        type: "billing.auto_topup_succeeded",
        occurred_at: Date.parse(at),
        data: { customer_id: organizationId, feature_id: "ai_tokens", quantity_granted: 20 },
      });
    // It worked before the failure, and arrives late.
    expect((await succeed("2027-01-15T09:00:00Z")).status).toBe(200);
    expect((await notices())[0]!.readAt).toBeNull();
    expect((await succeed("2027-01-15T11:00:00Z")).status).toBe(200);
    expect((await notices())[0]!.readAt).not.toBeNull();
  });

  it("tells of a failure again on the same day, once a top-up has worked in between", async () => {
    const { organizationId, notices, send } = await setup();
    const at = (hour: string) => `2027-01-15T${hour}:00:00Z`;
    const succeed = (hour: string) =>
      deliver({
        type: "billing.auto_topup_succeeded",
        occurred_at: Date.parse(at(hour)),
        data: { customer_id: organizationId, feature_id: "ai_tokens" },
      });
    await deliver(failed(organizationId, "charge_failed", { at: at("09") }));
    // The admin reads it and gets a new card.
    await db
      .update(schema.issueNotifications)
      .set({ readAt: new Date("2027-01-15T09:30:00Z") })
      .where(eq(schema.issueNotifications.organizationId, organizationId));
    expect((await succeed("10")).status).toBe(200);
    expect((await succeed("11")).status).toBe(200);
    expect((await notices())[0]!.readAt).toEqual(new Date("2027-01-15T09:30:00Z"));

    await deliver(failed(organizationId, "charge_failed", { at: at("15") }));
    await deliver(failed(organizationId, "charge_failed", { at: at("16") }));
    const unread = (await notices()).filter(({ readAt }) => readAt === null);
    expect(unread).toMatchObject([{ createdAt: new Date(at("15")) }]);
    expect(send).toHaveBeenCalledWith([unread[0]!.id]);
  });

  it("turns it off when each try would fail, and leaves the others on", async () => {
    const { organizationId, notices } = await setup();
    await deliver(failed(organizationId, "charge_failed"));
    expect(turnOffMock).not.toHaveBeenCalled();
    await deliver(failed(organizationId, "payment_method_not_supported"));
    expect(turnOffMock).toHaveBeenCalledWith(organizationId, "key");
    expect(new Set((await notices()).map(({ payload }) => payload.errorCode))).toEqual(
      new Set(["payment_failed", "turned_off"]),
    );
  });

  it.each(["a_reason_we_do_not_know", null])("turns it off for the reason %s", async (reason) => {
    const { organizationId, notices } = await setup();
    const event = failed(organizationId, "");
    await deliver({ ...event, data: { ...event.data, reason } });
    expect(turnOffMock).toHaveBeenCalledWith(organizationId, "key");
    expect(await notices()).toMatchObject([{ payload: { errorCode: "turned_off" } }]);
  });

  it("asks for the event again when it can't be turned off", async () => {
    const { organizationId, notices } = await setup();
    turnOffMock.mockRejectedValueOnce(new Error("down"));
    expect((await deliver(failed(organizationId, "invalid_amount"))).status).toBe(500);
    expect(await notices()).toEqual([]);
  });

  it("says nothing about trouble that passes, other features, events and unknown workspaces", async () => {
    const { organizationId, notices } = await setup();
    for (const event of [
      failed(organizationId, "lock_contention"),
      failed(organizationId, "charge_failed", { featureId: "seats" }),
      failed(randomUUID(), "charge_failed"),
      { type: "customer.products.updated", data: {} },
    ]) {
      expect((await deliver(event)).status).toBe(200);
    }
    expect(await notices()).toEqual([]);
  });

  it("refuses what Autumn didn't sign, or signed long ago", async () => {
    const { organizationId, notices } = await setup();
    const event = failed(organizationId, "charge_failed");
    expect((await deliver(event, { signWith: generateWebhookSecret() })).status).toBe(401);
    expect((await deliver(event, { secondsAgo: 600 })).status).toBe(401);
    expect((await app.request("/", { method: "POST", body: JSON.stringify(event) })).status).toBe(
      401,
    );
    expect((await deliver("not json")).status).toBe(400);
    expect(await notices()).toEqual([]);
  });

  it("can't take deliveries without a secret", async () => {
    const response = await createAutumnWebhookRoutes({ secret: "" }).request("/", {
      method: "POST",
      body: "{}",
    });
    expect(response.status).toBe(503);
  });
});
