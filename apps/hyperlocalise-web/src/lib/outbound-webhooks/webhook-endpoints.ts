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

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { err, ok, type Result } from "@/lib/primitives/result/results";

import {
  attemptWebhookDelivery,
  type WebhookDeliveryRow,
  type WebhookSender,
} from "./webhook-deliveries";

export const WEBHOOK_TEST_EVENT_TYPE = "webhook.test";

export type WebhookDeliverySummary = {
  id: string;
  eventId: string | null;
  eventType: string;
  status: "pending" | "succeeded" | "failed";
  attemptCount: number;
  lastResponseStatus: number | null;
  lastError: string | null;
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
};

export type WebhookEndpointError = { code: "webhook_endpoint_not_found" };

function toDeliverySummary(row: WebhookDeliveryRow): WebhookDeliverySummary {
  return {
    id: row.id,
    eventId: row.eventId,
    eventType: row.eventType,
    status: row.status,
    attemptCount: row.attemptCount,
    lastResponseStatus: row.lastResponseStatus,
    lastError: row.lastError,
    lastAttemptAt: row.lastAttemptAt?.toISOString() ?? null,
    nextAttemptAt: row.status === "pending" ? row.nextAttemptAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function findEndpoint(organizationId: string, endpointId: string) {
  const [row] = await db
    .select()
    .from(schema.webhookEndpoints)
    .where(
      and(
        eq(schema.webhookEndpoints.organizationId, organizationId),
        eq(schema.webhookEndpoints.id, endpointId),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Sends a `webhook.test` event right away, outside the retry schedule, and reports the result. */
export async function sendWebhookTestEvent(input: {
  organizationId: string;
  endpointId: string;
  sender?: WebhookSender;
}): Promise<Result<WebhookDeliverySummary, WebhookEndpointError>> {
  const endpoint = await findEndpoint(input.organizationId, input.endpointId);
  if (!endpoint) {
    return err({ code: "webhook_endpoint_not_found" });
  }

  const eventId = randomUUID();
  const [delivery] = await db
    .insert(schema.webhookDeliveries)
    .values({
      organizationId: input.organizationId,
      endpointId: endpoint.id,
      eventId: null,
      eventType: WEBHOOK_TEST_EVENT_TYPE,
      payload: {
        id: eventId,
        type: WEBHOOK_TEST_EVENT_TYPE,
        createdAt: new Date().toISOString(),
        data: {},
      },
      // A test is sent once; it never joins the retry queue.
      status: "failed",
      claimedUntil: new Date(Date.now() + 60_000),
    })
    .returning();

  await attemptWebhookDelivery({ delivery: delivery!, endpoint, sender: input.sender, test: true });

  const [row] = await db
    .select()
    .from(schema.webhookDeliveries)
    .where(eq(schema.webhookDeliveries.id, delivery!.id))
    .limit(1);
  return ok(toDeliverySummary(row!));
}
