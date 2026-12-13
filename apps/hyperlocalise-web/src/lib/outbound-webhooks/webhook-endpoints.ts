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

import { and, count, desc, eq, ne } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { validatePublicHttpUrl } from "@/lib/security/ssrf-guard";

import {
  attemptWebhookDelivery,
  type WebhookDeliveryRow,
  type WebhookEndpointRow,
  type WebhookSender,
} from "./webhook-deliveries";
import type { WebhookEventType } from "./webhook-event-types";
import { mintWebhookSigningSecret } from "./webhook-signing";

export const MAX_WEBHOOK_ENDPOINTS_PER_ORGANIZATION = 20;
export const WEBHOOK_TEST_EVENT_TYPE = "webhook.test";
/** How long a rotated-out secret keeps signing deliveries when the caller does not say. */
export const DEFAULT_WEBHOOK_SECRET_GRACE_PERIOD_SECONDS = 24 * 60 * 60;
/** The longest grace period a rotation may ask for: seven days. */
export const MAX_WEBHOOK_SECRET_GRACE_PERIOD_SECONDS = 7 * 24 * 60 * 60;

export type WebhookEndpointSummary = {
  id: string;
  url: string;
  description: string | null;
  eventTypes: WebhookEventType[];
  projectId: string | null;
  enabled: boolean;
  /** Until when deliveries are also signed with the secret the last rotation replaced. */
  previousSecretExpiresAt: string | null;
  disabledReason: string | null;
  consecutiveFailures: number;
  createdAt: string;
  updatedAt: string;
};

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

export type WebhookEndpointError =
  | { code: "webhook_endpoint_not_found" }
  | { code: "webhook_endpoint_limit_reached" }
  | { code: "webhook_url_invalid" }
  | { code: "webhook_project_not_found" }
  | { code: "webhook_secret_encryption_failed" }
  | { code: "webhook_delivery_not_found" }
  | { code: "webhook_delivery_pending" }
  | { code: "webhook_delivery_not_redeliverable" }
  | { code: "webhook_endpoint_disabled" };

function toSummary(row: WebhookEndpointRow, now: Date = new Date()): WebhookEndpointSummary {
  const previousSecretExpiresAt =
    row.previousSecret && row.previousSecretExpiresAt && row.previousSecretExpiresAt > now
      ? row.previousSecretExpiresAt.toISOString()
      : null;
  return {
    id: row.id,
    url: row.url,
    description: row.description,
    eventTypes: row.eventTypes,
    projectId: row.projectId,
    enabled: row.disabledAt === null,
    previousSecretExpiresAt,
    disabledReason: row.disabledReason,
    consecutiveFailures: row.consecutiveFailures,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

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

/** HTTPS on a public host only; the address is checked again, with DNS, on every send. */
export function validateWebhookEndpointUrl(value: string): Result<string, WebhookEndpointError> {
  const result = validatePublicHttpUrl(value.trim());
  if (isErr(result) || result.value.protocol !== "https:") {
    return err({ code: "webhook_url_invalid" });
  }
  return ok(result.value.toString());
}

async function resolveWebhookProjectId(
  organizationId: string,
  projectId: string | null | undefined,
): Promise<Result<string | null, WebhookEndpointError>> {
  if (!projectId) {
    return ok(null);
  }
  const [project] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(
      and(eq(schema.projects.id, projectId), eq(schema.projects.organizationId, organizationId)),
    )
    .limit(1);
  return project ? ok(project.id) : err({ code: "webhook_project_not_found" });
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

export async function listWebhookEndpoints(
  organizationId: string,
): Promise<WebhookEndpointSummary[]> {
  const rows = await db
    .select()
    .from(schema.webhookEndpoints)
    .where(eq(schema.webhookEndpoints.organizationId, organizationId))
    .orderBy(desc(schema.webhookEndpoints.createdAt));
  return rows.map((row) => toSummary(row));
}

/** Creates an endpoint. The plaintext secret is returned this once and never again. */
export async function createWebhookEndpoint(input: {
  organizationId: string;
  userId: string | null;
  url: string;
  description?: string | null;
  eventTypes: WebhookEventType[];
  projectId?: string | null;
}): Promise<Result<{ endpoint: WebhookEndpointSummary; secret: string }, WebhookEndpointError>> {
  const url = validateWebhookEndpointUrl(input.url);
  if (isErr(url)) {
    return url;
  }
  const projectId = await resolveWebhookProjectId(input.organizationId, input.projectId);
  if (isErr(projectId)) {
    return projectId;
  }

  const [existing] = await db
    .select({ count: count() })
    .from(schema.webhookEndpoints)
    .where(eq(schema.webhookEndpoints.organizationId, input.organizationId));
  if ((existing?.count ?? 0) >= MAX_WEBHOOK_ENDPOINTS_PER_ORGANIZATION) {
    return err({ code: "webhook_endpoint_limit_reached" });
  }

  const minted = mintWebhookSigningSecret();
  if (isErr(minted)) {
    return minted;
  }

  const [row] = await db
    .insert(schema.webhookEndpoints)
    .values({
      organizationId: input.organizationId,
      url: url.value,
      description: input.description?.trim() || null,
      eventTypes: [...new Set(input.eventTypes)],
      projectId: projectId.value,
      secret: minted.value.encrypted,
      createdByUserId: input.userId,
    })
    .returning();
  return ok({ endpoint: toSummary(row!), secret: minted.value.secret });
}

export async function updateWebhookEndpoint(input: {
  organizationId: string;
  endpointId: string;
  url?: string;
  description?: string | null;
  eventTypes?: WebhookEventType[];
  projectId?: string | null;
  enabled?: boolean;
}): Promise<Result<WebhookEndpointSummary, WebhookEndpointError>> {
  const existing = await findEndpoint(input.organizationId, input.endpointId);
  if (!existing) {
    return err({ code: "webhook_endpoint_not_found" });
  }

  const changes: Partial<typeof schema.webhookEndpoints.$inferInsert> = {};
  if (input.url !== undefined) {
    const url = validateWebhookEndpointUrl(input.url);
    if (isErr(url)) {
      return url;
    }
    changes.url = url.value;
  }
  if (input.description !== undefined) {
    changes.description = input.description?.trim() || null;
  }
  if (input.eventTypes !== undefined) {
    changes.eventTypes = [...new Set(input.eventTypes)];
  }
  if (input.projectId !== undefined) {
    const projectId = await resolveWebhookProjectId(input.organizationId, input.projectId);
    if (isErr(projectId)) {
      return projectId;
    }
    changes.projectId = projectId.value;
  }
  if (input.enabled === true && existing.disabledAt) {
    changes.disabledAt = null;
    changes.disabledReason = null;
    changes.consecutiveFailures = 0;
  } else if (input.enabled === false && !existing.disabledAt) {
    changes.disabledAt = new Date();
    changes.disabledReason = "disabled_by_user";
  }

  if (Object.keys(changes).length === 0) {
    return ok(toSummary(existing));
  }

  const [row] = await db
    .update(schema.webhookEndpoints)
    .set(changes)
    .where(eq(schema.webhookEndpoints.id, existing.id))
    .returning();
  return ok(toSummary(row!));
}

export async function deleteWebhookEndpoint(input: {
  organizationId: string;
  endpointId: string;
}): Promise<Result<void, WebhookEndpointError>> {
  const deleted = await db
    .delete(schema.webhookEndpoints)
    .where(
      and(
        eq(schema.webhookEndpoints.organizationId, input.organizationId),
        eq(schema.webhookEndpoints.id, input.endpointId),
      ),
    )
    .returning({ id: schema.webhookEndpoints.id });
  return deleted.length === 0 ? err({ code: "webhook_endpoint_not_found" }) : ok(undefined);
}

/**
 * Replaces the signing secret. The old one keeps signing deliveries alongside the new one for
 * `gracePeriodSeconds` (a day by default; 0 drops it at once), so a receiver can switch without
 * failing deliveries. A rotation during a grace period ends that one: only the secret it replaces
 * is kept.
 */
export async function rotateWebhookEndpointSecret(input: {
  organizationId: string;
  endpointId: string;
  gracePeriodSeconds?: number;
  now?: Date;
}): Promise<
  Result<{ secret: string; previousSecretExpiresAt: string | null }, WebhookEndpointError>
> {
  const existing = await findEndpoint(input.organizationId, input.endpointId);
  if (!existing) {
    return err({ code: "webhook_endpoint_not_found" });
  }
  const minted = mintWebhookSigningSecret();
  if (isErr(minted)) {
    return minted;
  }
  const now = input.now ?? new Date();
  const grace = Math.min(
    Math.max(
      0,
      Math.floor(input.gracePeriodSeconds ?? DEFAULT_WEBHOOK_SECRET_GRACE_PERIOD_SECONDS),
    ),
    MAX_WEBHOOK_SECRET_GRACE_PERIOD_SECONDS,
  );
  const previousSecretExpiresAt = grace > 0 ? new Date(now.getTime() + grace * 1000) : null;
  await db
    .update(schema.webhookEndpoints)
    .set({
      secret: minted.value.encrypted,
      previousSecret: previousSecretExpiresAt ? existing.secret : null,
      previousSecretExpiresAt,
    })
    .where(eq(schema.webhookEndpoints.id, existing.id));
  return ok({
    secret: minted.value.secret,
    previousSecretExpiresAt: previousSecretExpiresAt?.toISOString() ?? null,
  });
}

/**
 * Queues a finished delivery to be sent again on the next tick, with the same `webhook-id` and
 * body and a fresh retry schedule. A delivery still pending, and a test event, cannot be.
 */
export async function redeliverWebhookDelivery(input: {
  organizationId: string;
  endpointId: string;
  deliveryId: string;
  now?: Date;
}): Promise<Result<WebhookDeliverySummary, WebhookEndpointError>> {
  const endpoint = await findEndpoint(input.organizationId, input.endpointId);
  if (!endpoint) {
    return err({ code: "webhook_endpoint_not_found" });
  }
  const [delivery] = await db
    .select()
    .from(schema.webhookDeliveries)
    .where(
      and(
        eq(schema.webhookDeliveries.endpointId, endpoint.id),
        eq(schema.webhookDeliveries.id, input.deliveryId),
      ),
    )
    .limit(1);
  if (!delivery) {
    return err({ code: "webhook_delivery_not_found" });
  }
  if (delivery.eventId === null || delivery.eventType === WEBHOOK_TEST_EVENT_TYPE) {
    return err({ code: "webhook_delivery_not_redeliverable" });
  }
  if (endpoint.disabledAt) {
    return err({ code: "webhook_endpoint_disabled" });
  }

  const now = input.now ?? new Date();
  const [row] = await db
    .update(schema.webhookDeliveries)
    .set({
      status: "pending",
      attemptCount: 0,
      nextAttemptAt: now,
      claimedUntil: null,
      completedAt: null,
    })
    .where(
      and(
        eq(schema.webhookDeliveries.id, delivery.id),
        ne(schema.webhookDeliveries.status, "pending"),
      ),
    )
    .returning();
  if (!row) {
    return err({ code: "webhook_delivery_pending" });
  }
  return ok(toDeliverySummary(row));
}

export async function listWebhookDeliveries(input: {
  organizationId: string;
  endpointId: string;
  limit?: number;
}): Promise<Result<WebhookDeliverySummary[], WebhookEndpointError>> {
  const existing = await findEndpoint(input.organizationId, input.endpointId);
  if (!existing) {
    return err({ code: "webhook_endpoint_not_found" });
  }
  const rows = await db
    .select()
    .from(schema.webhookDeliveries)
    .where(eq(schema.webhookDeliveries.endpointId, existing.id))
    .orderBy(desc(schema.webhookDeliveries.createdAt))
    .limit(Math.min(input.limit ?? 50, 100));
  return ok(rows.map(toDeliverySummary));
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
