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
  forbiddenResponse,
  notFoundResponse,
  serviceUnavailableResponse,
} from "@/api/response.schema";
import { BRAZE_PIPES_SLUG } from "@/lib/braze/constants";
import { deleteBrazeConnectionSettings } from "@/lib/braze/settings";
import { CUSTOMER_IO_PIPES_SLUG } from "@/lib/customer-io/constants";
import { deleteCustomerIoConnectionSettings } from "@/lib/customer-io/settings";
import { createPipesAuthorizeUrl, deletePipesConnectedAccount } from "@/lib/pipes/accounts";
import { getWorkosPipesProviderAvailability, supportsPipesOAuth } from "@/lib/pipes/availability";
import { getPipesConnectionStatus } from "@/lib/pipes/status";
import type { PipesStatus } from "@/lib/pipes/types";
import { enqueueIntegrationDisconnectedActivity } from "@/lib/activity-log/integration-events";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { isErr } from "@/lib/primitives/result/results";

import { pipesProviderParamSchema } from "./pipes.schema";

function canReadPipes(role: AuthVariables["auth"]["membership"]["role"]) {
  return hasCapability(role, "integrations:read");
}

function canWritePipes(role: AuthVariables["auth"]["membership"]["role"]) {
  return hasCapability(role, "integrations:write");
}

const validateProviderParams = validator("param", (value, c) => {
  const parsed = pipesProviderParamSchema.safeParse({ provider: value.provider });
  if (!parsed.success) {
    return notFoundResponse(c, "unknown_pipes_provider");
  }
  return parsed.data;
});

export function createPipesRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/:provider/authorize-url", validateProviderParams, async (c) => {
      if (!canWritePipes(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const { provider } = c.req.valid("param");
      const availabilityResult = await getWorkosPipesProviderAvailability(provider, {
        workosUserId: c.var.auth.user.workosUserId,
        workosOrganizationId: c.var.auth.organization.workosOrganizationId,
      });
      if (isErr(availabilityResult)) {
        return serviceUnavailableResponse(
          c,
          availabilityResult.error.code,
          availabilityResult.error.message,
        );
      }
      if (!supportsPipesOAuth(availabilityResult.value)) {
        return serviceUnavailableResponse(
          c,
          "pipes_oauth_unavailable",
          "This integration connects with an API key, not by signing in.",
        );
      }

      const organizationSlug = c.var.auth.organization.slug;
      const requestUrl = new URL(c.req.url);
      const result = await createPipesAuthorizeUrl({
        provider,
        localOrganizationId: c.var.auth.organization.localOrganizationId,
        workosUserId: c.var.auth.user.workosUserId,
        ...(organizationSlug
          ? {
              returnTo: `${requestUrl.origin}/org/${organizationSlug}/integrations?pipesCallback=${encodeURIComponent(provider)}`,
            }
          : {}),
      });

      if (isErr(result)) {
        return serviceUnavailableResponse(c, result.error.code, result.error.message);
      }

      return c.json({ url: result.value.url }, 200);
    })
    .delete("/:provider", validateProviderParams, async (c) => {
      if (!canWritePipes(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const { provider } = c.req.valid("param");
      const result = await deletePipesConnectedAccount({
        provider,
        localOrganizationId: c.var.auth.organization.localOrganizationId,
        workosUserId: c.var.auth.user.workosUserId,
      });

      if (isErr(result)) {
        if (result.error.code === "pipes_not_connected") {
          return notFoundResponse(c, result.error.code, result.error.message);
        }

        return serviceUnavailableResponse(c, result.error.code, result.error.message);
      }

      if (provider === BRAZE_PIPES_SLUG) {
        await deleteBrazeConnectionSettings({
          localOrganizationId: c.var.auth.organization.localOrganizationId,
          workosUserId: c.var.auth.user.workosUserId,
        });
      }

      if (provider === CUSTOMER_IO_PIPES_SLUG) {
        await deleteCustomerIoConnectionSettings({
          localOrganizationId: c.var.auth.organization.localOrganizationId,
          workosUserId: c.var.auth.user.workosUserId,
        });
      }

      await enqueueIntegrationDisconnectedActivity({
        ...sessionActivityActor(c.var.auth.user.localUserId),
        connectionId: provider,
        integrationKind: provider,
        organizationId: c.var.auth.organization.localOrganizationId,
      });

      return c.body(null, 204);
    })
    .get("/:provider/availability", validateProviderParams, async (c) => {
      if (!canReadPipes(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const { provider } = c.req.valid("param");
      const result = await getWorkosPipesProviderAvailability(provider, {
        workosUserId: c.var.auth.user.workosUserId,
        workosOrganizationId: c.var.auth.organization.workosOrganizationId,
      });
      if (isErr(result)) {
        return serviceUnavailableResponse(c, result.error.code, result.error.message);
      }

      return c.json({ availability: result.value }, 200);
    })
    .get("/:provider", validateProviderParams, async (c) => {
      if (!canReadPipes(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const { provider } = c.req.valid("param");
      const result = await getPipesConnectionStatus({
        provider,
        localOrganizationId: c.var.auth.organization.localOrganizationId,
        workosUserId: c.var.auth.user.workosUserId,
        workosOrganizationId: c.var.auth.organization.workosOrganizationId,
      });

      if (isErr(result)) {
        return serviceUnavailableResponse(c, result.error.code, result.error.message);
      }

      const pipe: PipesStatus = { provider, ...result.value };
      return c.json({ pipe }, 200);
    });
}
