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
  notFoundResponse,
} from "@/api/response.schema";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import {
  enqueueIntegrationConnectedActivity,
  enqueueIntegrationCredentialRotatedActivity,
  enqueueIntegrationDisconnectedActivity,
} from "@/lib/activity-log/integration-events";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import {
  createSemrushConnection,
  deleteSemrushConnection,
  getSemrushConnection,
  listSemrushConnections,
  updateSemrushConnection,
} from "@/lib/semrush/connections";
import type { SemrushConnectionError } from "@/lib/semrush/types";
import { isErr } from "@/lib/primitives/result/results";

import {
  createSemrushConnectionBodySchema,
  semrushConnectionIdParamSchema,
  updateSemrushConnectionBodySchema,
} from "./semrush-connection.schema";

const validateConnectionParams = validator("param", (value, c) => {
  const parsed = semrushConnectionIdParamSchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(c, "invalid_semrush_connection_id");
  }
  return parsed.data;
});

const validateCreateBody = validator("json", (value, c) => {
  const parsed = createSemrushConnectionBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_semrush_connection_payload",
      "Semrush connection payload is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateUpdateBody = validator("json", (value, c) => {
  const parsed = updateSemrushConnectionBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_semrush_connection_payload",
      "Semrush connection payload is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

function canReadSemrush(role: AuthVariables["auth"]["membership"]["role"]) {
  return hasCapability(role, "integrations:read");
}

function canWriteSemrush(role: AuthVariables["auth"]["membership"]["role"]) {
  return hasCapability(role, "provider_credentials:write");
}

function mapSemrushConnectionError(
  c: Parameters<typeof badRequestResponse>[0],
  error: SemrushConnectionError,
) {
  switch (error.code) {
    case "semrush_connection_not_found":
      return notFoundResponse(c, error.code, error.message);
    case "semrush_connection_in_use":
      return conflictResponse(c, error.code, error.message);
    default:
      return badRequestResponse(c, error.code, error.message);
  }
}

export function createSemrushConnectionRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      if (!canReadSemrush(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const semrushConnections = await listSemrushConnections({
        organizationId: c.var.auth.organization.localOrganizationId,
      });

      return c.json({ semrushConnections }, 200);
    })
    .post("/", validateCreateBody, async (c) => {
      if (!canWriteSemrush(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const body = c.req.valid("json");
      const result = await createSemrushConnection({
        organizationId: c.var.auth.organization.localOrganizationId,
        userId: c.var.auth.user.localUserId,
        displayName: body.displayName,
        apiKey: body.apiKey,
        enabled: body.enabled ?? true,
        // Default true so mistyped keys never become selectable automation tools.
        validate: body.validate !== false,
      });

      if (isErr(result)) {
        return mapSemrushConnectionError(c, result.error);
      }

      serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.integrationConnected, {
        status: "created",
        source: "semrush",
      });

      await enqueueIntegrationConnectedActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        connectionId: result.value.id,
        integrationKind: "semrush",
        organizationId: c.var.auth.organization.localOrganizationId,
      });

      return c.json({ semrushConnection: result.value }, 201);
    })
    .get("/:connectionId", validateConnectionParams, async (c) => {
      if (!canReadSemrush(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const { connectionId } = c.req.valid("param");
      const semrushConnection = await getSemrushConnection({
        organizationId: c.var.auth.organization.localOrganizationId,
        connectionId,
      });

      if (!semrushConnection) {
        return notFoundResponse(c, "semrush_connection_not_found");
      }

      return c.json({ semrushConnection }, 200);
    })
    .patch("/:connectionId", validateConnectionParams, validateUpdateBody, async (c) => {
      if (!canWriteSemrush(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const { connectionId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await updateSemrushConnection({
        organizationId: c.var.auth.organization.localOrganizationId,
        userId: c.var.auth.user.localUserId,
        connectionId,
        displayName: body.displayName,
        apiKey: body.apiKey,
        enabled: body.enabled,
        validate: body.apiKey !== undefined ? body.validate !== false : body.validate,
      });

      if (isErr(result)) {
        return mapSemrushConnectionError(c, result.error);
      }

      if (!result.value) {
        return notFoundResponse(c, "semrush_connection_not_found");
      }

      if (body.apiKey !== undefined) {
        await enqueueIntegrationCredentialRotatedActivity({
          ...sessionActivityActor(c.var.auth.user.localUserId),
          connectionId: connectionId,
          integrationKind: "semrush",
          organizationId: c.var.auth.organization.localOrganizationId,
        });
      }

      return c.json({ semrushConnection: result.value }, 200);
    })
    .delete("/:connectionId", validateConnectionParams, async (c) => {
      if (!canWriteSemrush(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const { connectionId } = c.req.valid("param");
      const result = await deleteSemrushConnection({
        organizationId: c.var.auth.organization.localOrganizationId,
        connectionId,
      });

      if (isErr(result)) {
        return mapSemrushConnectionError(c, result.error);
      }

      if (!result.value) {
        return notFoundResponse(c, "semrush_connection_not_found");
      }

      await enqueueIntegrationDisconnectedActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        connectionId: connectionId,
        integrationKind: "semrush",
        organizationId: c.var.auth.organization.localOrganizationId,
      });

      return c.body(null, 204);
    });
}
