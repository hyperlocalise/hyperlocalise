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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { hashContentfulWebhookSecret } from "@/lib/contentful/webhook";
import { db, schema } from "@/lib/database/client";

const { startSyncsMock, dispatchMock } = vi.hoisted(() => ({
  startSyncsMock: vi.fn(),
  dispatchMock: vi.fn(),
}));

vi.mock("@/lib/projects/content-sync/project-content-sync", () => ({
  startContentfulPublishContentSyncs: startSyncsMock,
}));
vi.mock("@/lib/agents/workspace-automation-dispatcher", () => ({
  dispatchWorkspaceAutomationsForContentfulWebhook: dispatchMock,
}));

import { createContentfulWebhookRoutes } from "./contentful-webhook.route";

const queue = { enqueue: vi.fn() };

async function seedSubscription(contentTypeIds: string[]) {
  const [organization] = await db
    .insert(schema.organizations)
    .values({
      workosOrganizationId: `org_${randomUUID()}`,
      name: "Contentful",
      slug: `contentful-${randomUUID()}`,
    })
    .returning();
  const [connection] = await db
    .insert(schema.contentfulConnections)
    .values({
      organizationId: organization!.id,
      displayName: "Marketing site",
      spaceId: "space",
      environmentId: "master",
      contentTypeIds,
      encryptionAlgorithm: "aes-256-gcm",
      ciphertext: "token",
      iv: "iv",
      authTag: "tag",
      keyVersion: 1,
      maskedTokenSuffix: "oken",
    })
    .returning();
  const [subscription] = await db
    .insert(schema.contentfulWebhookSubscriptions)
    .values({
      organizationId: organization!.id,
      connectionId: connection!.id,
      secretHash: hashContentfulWebhookSecret("secret"),
      status: "active",
    })
    .returning();
  return { connection: connection!, subscription: subscription! };
}

function publish(subscriptionId: string, contentTypeId: string, secret = "secret") {
  return createContentfulWebhookRoutes({ projectContentSyncQueue: queue }).request(
    `/${subscriptionId}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-contentful-topic": "ContentManagement.Entry.publish",
        "x-hyperlocalise-webhook-secret": secret,
      },
      body: JSON.stringify({
        sys: { id: "entry", type: "Entry", contentType: { sys: { id: contentTypeId } } },
      }),
    },
  );
}

describe("contentful webhook", () => {
  beforeEach(() => {
    startSyncsMock.mockReset().mockResolvedValue({ started: 1 });
    dispatchMock.mockReset().mockResolvedValue([]);
  });

  it("starts the syncs, and automations only for the connection's content types", async () => {
    const { connection, subscription } = await seedSubscription(["article"]);

    expect((await publish(subscription.id, "page")).status).toBe(202);
    expect(startSyncsMock).toHaveBeenCalledWith({
      organizationId: connection.organizationId,
      connectionId: connection.id,
      contentTypeId: "page",
      queue,
    });
    expect(dispatchMock).not.toHaveBeenCalled();

    expect((await publish(subscription.id, "article")).status).toBe(202);
    expect(startSyncsMock).toHaveBeenCalledTimes(2);
    expect(dispatchMock).toHaveBeenCalledTimes(1);
  });

  it("still tells the automations when a sync can't start", async () => {
    startSyncsMock.mockRejectedValue(new Error("queue is down"));
    const { subscription } = await seedSubscription([]);

    expect((await publish(subscription.id, "page")).status).toBe(202);
    expect(dispatchMock).toHaveBeenCalledTimes(1);
  });

  it("starts nothing for a wrong secret or a connection that is off", async () => {
    const { connection, subscription } = await seedSubscription([]);
    expect((await publish(subscription.id, "page", "guess")).status).toBe(401);

    await db
      .update(schema.contentfulConnections)
      .set({ enabled: false })
      .where(eq(schema.contentfulConnections.id, connection.id));
    expect((await publish(subscription.id, "page")).status).toBe(202);
    expect(startSyncsMock).not.toHaveBeenCalled();
  });
});
