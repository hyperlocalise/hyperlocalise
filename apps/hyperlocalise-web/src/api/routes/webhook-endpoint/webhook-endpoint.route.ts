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

import { hasCapability } from "@/api/auth/policy";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import {
  badRequestResponse,
  conflictResponse,
  forbiddenResponse,
  internalErrorResponse,
  notFoundResponse,
  type JsonContext,
} from "@/api/response.schema";
import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  listWebhookDeliveries,
  listWebhookEndpoints,
  redeliverWebhookDelivery,
  rotateWebhookEndpointSecret,
  sendWebhookTestEvent,
  updateWebhookEndpoint,
  type WebhookEndpointError,
} from "@/lib/outbound-webhooks/webhook-endpoints";
import {
  changedFieldNames,
  enqueueConfigurationActivity,
} from "@/lib/activity-log/configuration-events";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { isErr } from "@/lib/primitives/result/results";

import {
  createWebhookEndpointBodySchema,
  rotateWebhookSecretBodySchema,
  updateWebhookEndpointBodySchema,
  webhookDeliveryParamsSchema,
  webhookEndpointParamsSchema,
} from "./webhook-endpoint.schema";

// Webhook endpoints sit with API keys under developer settings, behind the same capabilities.
const READ_CAPABILITY = "api_keys:read";
const WRITE_CAPABILITY = "api_keys:write";

const validateCreateBody = validator("json", (value, c) => {
  const parsed = createWebhookEndpointBodySchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : badRequestResponse(c, "invalid_webhook_endpoint_payload", parsed.error.issues[0]?.message);
});

const validateUpdateBody = validator("json", (value, c) => {
  const parsed = updateWebhookEndpointBodySchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : badRequestResponse(c, "invalid_webhook_endpoint_payload", parsed.error.issues[0]?.message);
});

// A rotation may come with no body at all; that is the default grace period.
const validateRotateBody = validator("json", (value, c) => {
  const parsed = rotateWebhookSecretBodySchema.safeParse(value ?? {});
  return parsed.success
    ? parsed.data
    : badRequestResponse(c, "invalid_webhook_rotation_payload", parsed.error.issues[0]?.message);
});

const validateDeliveryParams = validator("param", (value, c) => {
  const parsed = webhookDeliveryParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : notFoundResponse(c, "webhook_delivery_not_found");
});

const validateParams = validator("param", (value, c) => {
  const parsed = webhookEndpointParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : notFoundResponse(c, "webhook_endpoint_not_found");
});

function webhookEndpointErrorResponse(c: JsonContext, error: WebhookEndpointError) {
  switch (error.code) {
    case "webhook_endpoint_not_found":
      return notFoundResponse(c, error.code);
    case "webhook_endpoint_limit_reached":
      return conflictResponse(
        c,
        error.code,
        "This workspace has reached its webhook endpoint limit.",
      );
    case "webhook_url_invalid":
      return badRequestResponse(c, error.code, "Use an HTTPS URL on a public host.");
    case "webhook_project_not_found":
      return badRequestResponse(c, error.code, "Choose a project in this workspace.");
    case "webhook_secret_encryption_failed":
      return internalErrorResponse(c, error.code);
    case "webhook_delivery_not_found":
      return notFoundResponse(c, error.code);
    case "webhook_delivery_pending":
      return conflictResponse(c, error.code, "This delivery is still being sent.");
    case "webhook_delivery_not_redeliverable":
      return conflictResponse(c, error.code, "Test events cannot be sent again.");
    case "webhook_endpoint_disabled":
      return conflictResponse(c, error.code, "Turn the endpoint on before sending again.");
  }
}

export function createWebhookEndpointRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      if (!hasCapability(c.var.auth.membership.role, READ_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const webhookEndpoints = await listWebhookEndpoints(
        c.var.auth.organization.localOrganizationId,
      );
      return c.json({ webhookEndpoints }, 200);
    })
    .post("/", validateCreateBody, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, WRITE_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const body = c.req.valid("json");
      const result = await createWebhookEndpoint({
        organizationId: c.var.auth.organization.localOrganizationId,
        userId: c.var.auth.user.localUserId,
        url: body.url,
        description: body.description,
        eventTypes: body.eventTypes,
        projectId: body.projectId,
      });
      if (isErr(result)) {
        return webhookEndpointErrorResponse(c, result.error);
      }
      await enqueueConfigurationActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        eventType: "webhook_endpoint_created",
        organizationId: c.var.auth.organization.localOrganizationId,
        payload: { resourceId: result.value.endpoint.id },
        targetId: result.value.endpoint.id,
        targetKind: "webhook_endpoint",
      });
      return c.json({ webhookEndpoint: result.value.endpoint, secret: result.value.secret }, 201);
    })
    .patch("/:endpointId", validateParams, validateUpdateBody, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, WRITE_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const { endpointId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await updateWebhookEndpoint({
        organizationId: c.var.auth.organization.localOrganizationId,
        endpointId,
        ...body,
      });
      if (isErr(result)) {
        return webhookEndpointErrorResponse(c, result.error);
      }
      await enqueueConfigurationActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        eventType: "webhook_endpoint_updated",
        organizationId: c.var.auth.organization.localOrganizationId,
        payload: { changedFields: changedFieldNames(body), resourceId: endpointId },
        targetId: endpointId,
        targetKind: "webhook_endpoint",
      });
      return c.json({ webhookEndpoint: result.value }, 200);
    })
    .delete("/:endpointId", validateParams, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, WRITE_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const result = await deleteWebhookEndpoint({
        organizationId: c.var.auth.organization.localOrganizationId,
        endpointId: c.req.valid("param").endpointId,
      });
      if (isErr(result)) {
        return webhookEndpointErrorResponse(c, result.error);
      }
      await enqueueConfigurationActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        eventType: "webhook_endpoint_deleted",
        organizationId: c.var.auth.organization.localOrganizationId,
        payload: { resourceId: c.req.valid("param").endpointId },
        targetId: c.req.valid("param").endpointId,
        targetKind: "webhook_endpoint",
      });
      return c.body(null, 204);
    })
    .post("/:endpointId/rotate-secret", validateParams, validateRotateBody, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, WRITE_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const result = await rotateWebhookEndpointSecret({
        organizationId: c.var.auth.organization.localOrganizationId,
        endpointId: c.req.valid("param").endpointId,
        gracePeriodSeconds: c.req.valid("json").gracePeriodSeconds,
      });
      if (isErr(result)) {
        return webhookEndpointErrorResponse(c, result.error);
      }
      await enqueueConfigurationActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        eventType: "webhook_endpoint_secret_rotated",
        organizationId: c.var.auth.organization.localOrganizationId,
        payload: { resourceId: c.req.valid("param").endpointId },
        targetId: c.req.valid("param").endpointId,
        targetKind: "webhook_endpoint",
      });
      return c.json(
        {
          secret: result.value.secret,
          previousSecretExpiresAt: result.value.previousSecretExpiresAt,
        },
        200,
      );
    })
    .post("/:endpointId/test", validateParams, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, WRITE_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const result = await sendWebhookTestEvent({
        organizationId: c.var.auth.organization.localOrganizationId,
        endpointId: c.req.valid("param").endpointId,
      });
      if (isErr(result)) {
        return webhookEndpointErrorResponse(c, result.error);
      }
      return c.json({ webhookDelivery: result.value }, 200);
    })
    .get("/:endpointId/deliveries", validateParams, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, READ_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const result = await listWebhookDeliveries({
        organizationId: c.var.auth.organization.localOrganizationId,
        endpointId: c.req.valid("param").endpointId,
      });
      if (isErr(result)) {
        return webhookEndpointErrorResponse(c, result.error);
      }
      return c.json({ webhookDeliveries: result.value }, 200);
    })
    .post("/:endpointId/deliveries/:deliveryId/redeliver", validateDeliveryParams, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, WRITE_CAPABILITY)) {
        return forbiddenResponse(c);
      }
      const { endpointId, deliveryId } = c.req.valid("param");
      const result = await redeliverWebhookDelivery({
        organizationId: c.var.auth.organization.localOrganizationId,
        endpointId,
        deliveryId,
      });
      if (isErr(result)) {
        return webhookEndpointErrorResponse(c, result.error);
      }
      return c.json({ webhookDelivery: result.value }, 202);
    });
}
