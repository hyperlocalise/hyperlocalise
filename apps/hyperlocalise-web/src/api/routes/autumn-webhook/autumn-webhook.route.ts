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
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";

import { badRequestResponse, unauthorizedResponse } from "@/api/response.schema";
import type { AutoTopupFailure } from "@/lib/billing/auto-topup-failure";
import { turnOffAutoTopup } from "@/lib/billing/auto-topup";
import { getAutumnSecretKey } from "@/lib/billing/autumn-config";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { db } from "@/lib/database/client";
import { env } from "@/lib/env";
import { createLogger } from "@/lib/log";
import {
  markAutoTopupFailuresRead,
  notifyAutoTopupFailed,
} from "@/lib/notifications/auto-topup-notifications";
import { verifyWebhookSignature } from "@/lib/outbound-webhooks/webhook-signing";

const logger = createLogger("autumn-webhook");

/** An older or newer delivery may be a replay. The same five minutes as Svix's own libraries. */
const TIMESTAMP_TOLERANCE_SECONDS = 5 * 60;

const autoTopupEventSchema = z.object({
  type: z.enum(["billing.auto_topup_succeeded", "billing.auto_topup_failed"]),
  /** In milliseconds or as text. The delivery's own time is used when it is missing. */
  occurred_at: z.union([z.number(), z.string()]).nullish(),
  data: z.object({
    /** Our workspace id. */
    customer_id: z.uuid(),
    feature_id: z.string(),
    reason: z.string().nullish(),
  }),
});

const FAILURES: Record<string, AutoTopupFailure> = {
  charge_failed: "payment_failed",
  payment_method_delayed: "payment_failed",
  suspended_after_failures: "paused",
  failed_attempt_limit_reached: "paused",
  purchase_limit_reached: "monthly_limit",
  missing_payment_method: "no_payment_method",
  // Autumn doesn't pause for these and would fail each time, while the AI checks let work go on.
  payment_method_not_supported: "turned_off",
  missing_customer_email: "turned_off",
  missing_customer_product: "turned_off",
  invalid_amount: "turned_off",
  grant_limit_reached: "turned_off",
  configuration_unavailable: "turned_off",
};

/** Autumn's own trouble. It tries again by itself, and admins can do nothing about it. */
const PASSING_REASONS: ReadonlySet<string> = new Set([
  "lock_contention",
  "redis_unavailable",
  "execution_error",
]);

function isSigned(headers: Headers, body: string, secret: string): boolean {
  const messageId = headers.get("svix-id");
  const timestampSeconds = Number(headers.get("svix-timestamp") ?? Number.NaN);
  const signatureHeader = headers.get("svix-signature");
  if (!messageId || !signatureHeader || !Number.isInteger(timestampSeconds)) return false;
  if (Math.abs(Date.now() / 1000 - timestampSeconds) > TIMESTAMP_TOLERANCE_SECONDS) return false;
  // Svix signs as the Standard Webhooks spec says, like our own webhooks.
  return verifyWebhookSignature({ secret, messageId, timestampSeconds, body, signatureHeader });
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function occurredAt(value: number | string | null | undefined): Date {
  const date = value == null ? new Date() : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

/** Tells admins when Autumn could not top up AI credit. A failed delivery is sent again by Autumn. */
export function createAutumnWebhookRoutes(options: { secret?: string } = {}) {
  return new Hono().post(
    "/",
    bodyLimit({
      maxSize: 1024 * 1024,
      onError: (c) => c.json({ error: "payload_too_large" }, 413),
    }),
    async (c) => {
      const secret = options.secret ?? env.AUTUMN_WEBHOOK_SECRET;
      if (!secret) {
        logger.warn("autumn webhook secret not configured");
        return c.json({ error: "autumn_webhook_not_configured" }, 503);
      }
      const body = await c.req.text();
      if (!isSigned(c.req.raw.headers, body, secret)) {
        return unauthorizedResponse(c, "invalid_autumn_webhook_signature");
      }

      const payload = parseJson(body);
      if (payload === null) return badRequestResponse(c, "invalid_autumn_webhook_payload");
      const event = autoTopupEventSchema.safeParse(payload);
      if (!event.success || event.data.data.feature_id !== autumnFeatureIds.aiTokens) {
        return c.json({ ok: true, ignored: true });
      }

      const { type, data } = event.data;
      const organizationId = data.customer_id;
      const at = occurredAt(event.data.occurred_at);
      if (type === "billing.auto_topup_succeeded") {
        await markAutoTopupFailuresRead(db, { organizationId, occurredAt: at });
        logger.info({ organizationId }, "auto top-up succeeded");
        return c.json({ ok: true });
      }

      const reason = data.reason ?? "unknown";
      if (PASSING_REASONS.has(reason)) {
        logger.warn({ organizationId, reason }, "auto top-up failed for now");
        return c.json({ ok: true, ignored: true });
      }
      const failure = FAILURES[reason] ?? "other";
      if (failure === "turned_off") {
        const secretKey = getAutumnSecretKey();
        // An error answers 500, and Autumn sends the event again.
        if (!secretKey) throw new Error("Autumn is not configured");
        await turnOffAutoTopup(organizationId, secretKey);
      }
      const notified = await notifyAutoTopupFailed(db, {
        organizationId,
        failure,
        occurredAt: at,
      });
      logger.info({ organizationId, reason, notified }, "auto top-up failed");
      return c.json({ ok: true });
    },
  );
}
