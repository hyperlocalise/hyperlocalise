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
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import {
  enqueueIntegrationConnectedActivity,
  enqueueIntegrationCredentialRotatedActivity,
  enqueueIntegrationDisconnectedActivity,
} from "@/lib/activity-log/integration-events";
import { isErr } from "@/lib/primitives/result/results";
import {
  checkZendeskSettings,
  createZendeskConnection,
  deleteZendeskConnection,
  discoverZendeskHelpCenter,
  getZendeskConnection,
  isZendeskHelpCenterConnected,
  listZendeskConnections,
  loadZendeskClient,
  updateZendeskConnection,
} from "@/lib/zendesk/connections";

import {
  createZendeskConnectionBodySchema,
  updateZendeskConnectionBodySchema,
  zendeskConnectionIdParamSchema,
} from "./zendesk-connection.schema";

const NOT_FOUND = "zendesk_connection_not_found";
const ALREADY_CONNECTED = "zendesk_help_center_already_connected";
const INVALID_PAYLOAD = "invalid_zendesk_connection_payload";

const validateConnectionParams = validator("param", (value, c) => {
  const parsed = zendeskConnectionIdParamSchema.safeParse(value);
  return parsed.success ? parsed.data : badRequestResponse(c, "invalid_zendesk_connection_id");
});

const validateCreateBody = validator("json", (value, c) => {
  const parsed = createZendeskConnectionBodySchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : badRequestResponse(
        c,
        INVALID_PAYLOAD,
        "Zendesk connection payload is invalid.",
        parsed.error.flatten(),
      );
});

const validateUpdateBody = validator("json", (value, c) => {
  const parsed = updateZendeskConnectionBodySchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : badRequestResponse(
        c,
        INVALID_PAYLOAD,
        "Zendesk connection payload is invalid.",
        parsed.error.flatten(),
      );
});

function canRead(auth: AuthVariables["auth"]) {
  return hasCapability(auth.membership.role, "integrations:read");
}

function canWrite(auth: AuthVariables["auth"]) {
  return hasCapability(auth.membership.role, "provider_credentials:write");
}

export function createZendeskConnectionRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      if (!canRead(c.var.auth)) {
        return forbiddenResponse(c);
      }
      const zendeskConnections = await listZendeskConnections(
        c.var.auth.organization.localOrganizationId,
      );
      return c.json({ zendeskConnections }, 200);
    })
    .post("/", validateCreateBody, async (c) => {
      if (!canWrite(c.var.auth)) {
        return forbiddenResponse(c);
      }
      const payload = c.req.valid("json");
      const organizationId = c.var.auth.organization.localOrganizationId;
      const userId = c.var.auth.user.localUserId;
      const settings = {
        subdomain: payload.subdomain,
        helpCenterSubdomain: payload.helpCenterSubdomain ?? payload.subdomain,
        clientId: payload.clientId,
        clientSecret: payload.clientSecret,
      };
      if (
        await isZendeskHelpCenterConnected({
          organizationId,
          helpCenterSubdomain: settings.helpCenterSubdomain,
        })
      ) {
        return conflictResponse(c, ALREADY_CONNECTED);
      }
      const checked = await checkZendeskSettings(settings);
      if (isErr(checked)) {
        return badRequestResponse(c, checked.error.code, checked.error.message);
      }
      const zendeskConnection = await createZendeskConnection({
        ...settings,
        displayName: payload.displayName,
        organizationId,
        userId,
      });
      if (!zendeskConnection) {
        return conflictResponse(c, ALREADY_CONNECTED);
      }
      await enqueueIntegrationConnectedActivity({
        ...sessionActivityActor(userId),
        connectionId: zendeskConnection.id,
        integrationKind: "zendesk",
        organizationId,
      });
      return c.json({ zendeskConnection }, 201);
    })
    .patch("/:connectionId", validateConnectionParams, validateUpdateBody, async (c) => {
      if (!canWrite(c.var.auth)) {
        return forbiddenResponse(c);
      }
      const { connectionId } = c.req.valid("param");
      const { displayName, credentials } = c.req.valid("json");
      const organizationId = c.var.auth.organization.localOrganizationId;
      const userId = c.var.auth.user.localUserId;
      const existing = await getZendeskConnection({ organizationId, connectionId });
      if (!existing) {
        return notFoundResponse(c, NOT_FOUND);
      }
      if (credentials) {
        const checked = await checkZendeskSettings({
          subdomain: existing.subdomain,
          helpCenterSubdomain: existing.helpCenterSubdomain,
          ...credentials,
        });
        if (isErr(checked)) {
          return badRequestResponse(c, checked.error.code, checked.error.message);
        }
      }
      const zendeskConnection = await updateZendeskConnection({
        organizationId,
        userId,
        connectionId,
        displayName,
        credentials,
      });
      if (!zendeskConnection) {
        return notFoundResponse(c, NOT_FOUND);
      }
      if (credentials) {
        await enqueueIntegrationCredentialRotatedActivity({
          ...sessionActivityActor(userId),
          connectionId,
          integrationKind: "zendesk",
          organizationId,
        });
      }
      return c.json({ zendeskConnection }, 200);
    })
    .delete("/:connectionId", validateConnectionParams, async (c) => {
      if (!canWrite(c.var.auth)) {
        return forbiddenResponse(c);
      }
      const { connectionId } = c.req.valid("param");
      const organizationId = c.var.auth.organization.localOrganizationId;
      if (!(await deleteZendeskConnection({ organizationId, connectionId }))) {
        return notFoundResponse(c, NOT_FOUND);
      }
      await enqueueIntegrationDisconnectedActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        connectionId,
        integrationKind: "zendesk",
        organizationId,
      });
      return c.body(null, 204);
    })
    .get("/:connectionId/help-center", validateConnectionParams, async (c) => {
      if (!canRead(c.var.auth)) {
        return forbiddenResponse(c);
      }
      const connection = {
        organizationId: c.var.auth.organization.localOrganizationId,
        connectionId: c.req.valid("param").connectionId,
      };
      if (!(await getZendeskConnection(connection))) {
        return notFoundResponse(c, NOT_FOUND);
      }
      const { client } = await loadZendeskClient(connection);
      const discovered = await discoverZendeskHelpCenter(client);
      if (isErr(discovered)) {
        return badRequestResponse(c, discovered.error.code, discovered.error.message);
      }
      return c.json({ zendeskHelpCenter: discovered.value }, 200);
    });
}
