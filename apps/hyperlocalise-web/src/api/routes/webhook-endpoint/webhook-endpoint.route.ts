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
import { validator } from "hono/validator";
import { z } from "zod";

import { hasCapability } from "@/api/auth/policy";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { forbiddenResponse, notFoundResponse } from "@/api/response.schema";
import { sendWebhookTestEvent } from "@/lib/outbound-webhooks/webhook-endpoints";
import { isErr } from "@/lib/primitives/result/results";

const WRITE_CAPABILITY = "api_keys:write";

const webhookEndpointParamsSchema = z.object({ endpointId: z.string().uuid() });

const validateParams = validator("param", (value, c) => {
  const parsed = webhookEndpointParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : notFoundResponse(c, "webhook_endpoint_not_found");
});

/**
 * Only "send a test event" runs here, because the delivery engine and the key that decrypts signing
 * secrets live in this app. go-svc serves the other webhook endpoint routes
 * (`apps/go-svc/settings-webhooks.go`), and hands this one on to `go-svc-settings-actions.ts` for
 * Iris.
 */
export function createWebhookEndpointRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .post("/:endpointId/test", validateParams, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, WRITE_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const result = await sendWebhookTestEvent({
        organizationId: c.var.auth.organization.localOrganizationId,
        endpointId: c.req.valid("param").endpointId,
      });
      if (isErr(result)) {
        return notFoundResponse(c, result.error.code);
      }
      return c.json({ webhookDelivery: result.value }, 200);
    });
}
