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
  apiErrorResponse,
  badRequestResponse,
  conflictResponse,
  forbiddenResponse,
  notFoundResponse,
} from "@/api/response.schema";
import {
  enqueueIntegrationConnectedActivity,
  enqueueIntegrationDisconnectedActivity,
} from "@/lib/activity-log/integration-events";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import {
  createMcpServerConnection,
  deleteMcpServerConnection,
  getMcpServerConnection,
  listMcpServerConnections,
  loadMcpServerConnectionWithSecret,
  recordMcpServerValidation,
  updateMcpServerConnection,
} from "@/lib/mcp-server-connections/connections";
import { listMcpServerTools } from "@/lib/mcp-server-connections/server-client";
import type { McpServerConnectionError } from "@/lib/mcp-server-connections/types";
import { isErr } from "@/lib/primitives/result/results";

import {
  createMcpServerConnectionBodySchema,
  mcpServerConnectionIdParamSchema,
  updateMcpServerConnectionBodySchema,
} from "./mcp-server-connection.schema";

const validateConnectionParams = validator("param", (value, c) => {
  const parsed = mcpServerConnectionIdParamSchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(c, "invalid_mcp_server_connection_id");
  }
  return parsed.data;
});

const validateCreateBody = validator("json", (value, c) => {
  const parsed = createMcpServerConnectionBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_mcp_server_connection_payload",
      "MCP server connection payload is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateUpdateBody = validator("json", (value, c) => {
  const parsed = updateMcpServerConnectionBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_mcp_server_connection_payload",
      "MCP server connection payload is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

function canReadMcpServers(role: AuthVariables["auth"]["membership"]["role"]) {
  return hasCapability(role, "integrations:read");
}

function canWriteMcpServers(role: AuthVariables["auth"]["membership"]["role"]) {
  return hasCapability(role, "provider_credentials:write");
}

function mapMcpServerConnectionError(
  c: Parameters<typeof badRequestResponse>[0],
  error: McpServerConnectionError,
) {
  switch (error.code) {
    case "mcp_server_connection_not_found":
      return notFoundResponse(c, error.code, error.message);
    case "mcp_server_connection_duplicate_url":
      return conflictResponse(c, error.code, error.message);
    case "mcp_server_unreachable":
    case "mcp_server_timeout":
    case "mcp_server_sign_in_refused":
    case "mcp_server_invalid_response":
      return apiErrorResponse(c, 502, error.code, error.message);
    default:
      return badRequestResponse(c, error.code, error.message);
  }
}

export function createMcpServerConnectionRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      if (!canReadMcpServers(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }

      const mcpServerConnections = await listMcpServerConnections({
        organizationId: c.var.auth.organization.localOrganizationId,
      });

      return c.json({ mcpServerConnections }, 200);
    })
    .post("/", validateCreateBody, async (c) => {
      if (!canWriteMcpServers(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }

      const body = c.req.valid("json");
      const result = await createMcpServerConnection({
        organizationId: c.var.auth.organization.localOrganizationId,
        userId: c.var.auth.user.localUserId,
        displayName: body.displayName,
        serverUrl: body.serverUrl,
        transport: body.transport,
        authKind: body.authKind,
        bearerToken: body.bearerToken,
        headers: body.headers,
        enabled: body.enabled,
      });

      if (isErr(result)) {
        return mapMcpServerConnectionError(c, result.error);
      }

      serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.integrationConnected, {
        status: "created",
        source: "mcp",
      });
      await enqueueIntegrationConnectedActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        connectionId: result.value.id,
        integrationKind: "mcp",
        organizationId: c.var.auth.organization.localOrganizationId,
      });

      return c.json({ mcpServerConnection: result.value }, 201);
    })
    .get("/:connectionId", validateConnectionParams, async (c) => {
      if (!canReadMcpServers(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }

      const { connectionId } = c.req.valid("param");
      const mcpServerConnection = await getMcpServerConnection({
        organizationId: c.var.auth.organization.localOrganizationId,
        connectionId,
      });

      if (!mcpServerConnection) {
        return notFoundResponse(c, "mcp_server_connection_not_found");
      }

      return c.json({ mcpServerConnection }, 200);
    })
    .get("/:connectionId/tools", validateConnectionParams, async (c) => {
      // Asks the server with the stored secret, so only those who may set that secret can do it.
      if (!canWriteMcpServers(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }

      const organizationId = c.var.auth.organization.localOrganizationId;
      const { connectionId } = c.req.valid("param");
      const loaded = await loadMcpServerConnectionWithSecret({ organizationId, connectionId });
      if (isErr(loaded)) {
        return mapMcpServerConnectionError(c, loaded.error);
      }

      const tools = await listMcpServerTools({ ...loaded.value, signal: c.req.raw.signal });
      if (c.req.raw.signal.aborted) {
        return apiErrorResponse(c, 502, "mcp_server_timeout");
      }
      await recordMcpServerValidation({
        organizationId,
        connectionId,
        error: isErr(tools) ? tools.error : null,
      });
      if (isErr(tools)) {
        return mapMcpServerConnectionError(c, tools.error);
      }

      return c.json({ mcpServerTools: tools.value }, 200);
    })
    .patch("/:connectionId", validateConnectionParams, validateUpdateBody, async (c) => {
      if (!canWriteMcpServers(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }

      const { connectionId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await updateMcpServerConnection({
        organizationId: c.var.auth.organization.localOrganizationId,
        userId: c.var.auth.user.localUserId,
        connectionId,
        displayName: body.displayName,
        serverUrl: body.serverUrl,
        transport: body.transport,
        authKind: body.authKind,
        bearerToken: body.bearerToken,
        headers: body.headers,
        enabled: body.enabled,
        allowedTools: body.allowedTools,
      });

      if (isErr(result)) {
        return mapMcpServerConnectionError(c, result.error);
      }

      if (!result.value) {
        return notFoundResponse(c, "mcp_server_connection_not_found");
      }

      return c.json({ mcpServerConnection: result.value }, 200);
    })
    .delete("/:connectionId", validateConnectionParams, async (c) => {
      if (!canWriteMcpServers(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }

      const { connectionId } = c.req.valid("param");
      const deleted = await deleteMcpServerConnection({
        organizationId: c.var.auth.organization.localOrganizationId,
        connectionId,
      });

      if (!deleted) {
        return notFoundResponse(c, "mcp_server_connection_not_found");
      }

      await enqueueIntegrationDisconnectedActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        connectionId,
        integrationKind: "mcp",
        organizationId: c.var.auth.organization.localOrganizationId,
      });

      return c.body(null, 204);
    });
}
