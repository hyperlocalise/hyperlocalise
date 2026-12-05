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
import { Hono, type Context } from "hono";
import { validator } from "hono/validator";

import { hasCapability } from "@/api/auth/policy";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { createLogger } from "@/lib/log";
import {
  badRequestResponse,
  forbiddenResponse,
  notFoundResponse,
  serviceUnavailableResponse,
} from "@/api/response.schema";
import {
  listCustomerIoBroadcastActions,
  listCustomerIoBroadcasts,
  listCustomerIoCampaignActions,
  listCustomerIoCampaigns,
  listCustomerIoNewsletterActions,
  listCustomerIoNewsletters,
  listCustomerIoTransactionalActions,
  listCustomerIoTransactionalMessages,
} from "@/lib/customer-io/client";
import { isCustomerIoRegion, type CustomerIoRegion } from "@/lib/customer-io/constants";
import { pingCustomerIoCredentials } from "@/lib/customer-io/ping";
import {
  getCustomerIoPipesConnectionStatus,
  loadCustomerIoPipesApiKey,
  saveCustomerIoPipesApiKey,
} from "@/lib/customer-io/pipes";
import {
  deleteCustomerIoConnectionSettings,
  getCustomerIoConnectionSettings,
  upsertCustomerIoConnectionSettings,
} from "@/lib/customer-io/settings";
import type { CustomerIoPipesError, CustomerIoSettingsError } from "@/lib/customer-io/types";
import {
  enqueueIntegrationConnectedActivity,
  enqueueIntegrationCredentialRotatedActivity,
} from "@/lib/activity-log/integration-events";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { isErr } from "@/lib/primitives/result/results";

import {
  customerIoActionsQuerySchema,
  customerIoLibraryQuerySchema,
  upsertCustomerIoConnectionBodySchema,
} from "./customer-io.schema";

function canReadCustomerIo(role: AuthVariables["auth"]["membership"]["role"]) {
  return hasCapability(role, "integrations:read");
}

function canWriteCustomerIo(role: AuthVariables["auth"]["membership"]["role"]) {
  return hasCapability(role, "integrations:write");
}

const logger = createLogger("customer-io-routes");

function mapCustomerIoError(
  c: Parameters<typeof badRequestResponse>[0],
  error: CustomerIoPipesError | CustomerIoSettingsError,
) {
  if (
    error.code === "customer_io_pipes_unavailable" ||
    error.code === "customer_io_temporarily_unavailable" ||
    error.code === "customer_io_pipes_provider_missing"
  ) {
    return serviceUnavailableResponse(c, error.code, error.message);
  }
  if (error.code === "customer_io_api_key_required") {
    return badRequestResponse(c, error.code, error.message);
  }
  if (
    error.code === "customer_io_region_missing" ||
    error.code === "customer_io_region_invalid" ||
    error.code === "customer_io_credentials_invalid" ||
    error.code === "customer_io_region_unreachable" ||
    error.code === "customer_io_permission_missing"
  ) {
    return badRequestResponse(c, error.code, error.message);
  }
  return notFoundResponse(c, error.code, error.message);
}

const validateUpsertBody = validator("json", (value, c) => {
  const parsed = upsertCustomerIoConnectionBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_customer_io_region",
      "Choose a Customer.io region (US or EU).",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateLibraryQuery = validator("query", (value, c) => {
  const parsed = customerIoLibraryQuerySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(c, "invalid_query_params", "Query parameters are invalid.");
  }
  return parsed.data;
});

const validateActionsQuery = validator("query", (value, c) => {
  const parsed = customerIoActionsQuerySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(c, "invalid_query_params", "Query parameters are invalid.");
  }
  return parsed.data;
});

export function createCustomerIoRoutes() {
  const libraryList = async (
    c: Context<{ Variables: AuthVariables }>,
    key: "broadcasts" | "campaigns" | "newsletters" | "transactionalMessages" | "actions",
    list: (input: { apiKey: string; region: CustomerIoRegion }) => Promise<
      Array<{
        id: string;
        name: string;
        updatedAt?: string | null;
      }>
    >,
  ) => {
    if (!canReadCustomerIo(c.var.auth.membership.role)) {
      return forbiddenResponse(c, "forbidden");
    }

    const localOrganizationId = c.var.auth.organization.localOrganizationId;
    const workosUserId = c.var.auth.user.workosUserId;
    const settings = await getCustomerIoConnectionSettings({
      localOrganizationId,
      workosUserId,
    });
    if (!settings || !isCustomerIoRegion(settings.region)) {
      return badRequestResponse(
        c,
        "customer_io_region_missing",
        "Save a Customer.io region in Integrations before using it.",
      );
    }
    const keyResult = await loadCustomerIoPipesApiKey({ localOrganizationId, workosUserId });
    if (isErr(keyResult)) {
      return mapCustomerIoError(c, keyResult.error);
    }

    try {
      const items = await list({
        apiKey: keyResult.value,
        region: settings.region,
      });
      if (items.length === 0) {
        logger.info({ key, region: settings.region }, "customer.io library list empty");
      }
      return c.json({ [key]: items }, 200);
    } catch (error) {
      logger.warn(
        { key, error: error instanceof Error ? error.message : String(error) },
        "customer.io library list failed",
      );
      return serviceUnavailableResponse(
        c,
        "customer_io_temporarily_unavailable",
        "Customer.io did not accept the request. Wait a moment and try again.",
      );
    }
  };

  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      if (!canReadCustomerIo(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const localOrganizationId = c.var.auth.organization.localOrganizationId;
      const workosUserId = c.var.auth.user.workosUserId;
      const statusResult = await getCustomerIoPipesConnectionStatus({
        localOrganizationId,
        workosUserId,
      });
      if (isErr(statusResult)) {
        return mapCustomerIoError(c, statusResult.error);
      }

      if (!statusResult.value.connected) {
        await deleteCustomerIoConnectionSettings({ localOrganizationId, workosUserId });
        return c.json({ customerIo: null }, 200);
      }

      const settings = await getCustomerIoConnectionSettings({
        localOrganizationId,
        workosUserId,
      });
      return c.json({ customerIo: settings }, 200);
    })
    .get("/broadcasts", validateLibraryQuery, async (c) => {
      return libraryList(c, "broadcasts", listCustomerIoBroadcasts);
    })
    .get("/campaigns", validateLibraryQuery, async (c) => {
      return libraryList(c, "campaigns", listCustomerIoCampaigns);
    })
    .get("/newsletters", validateLibraryQuery, async (c) => {
      return libraryList(c, "newsletters", listCustomerIoNewsletters);
    })
    .get("/transactional", validateLibraryQuery, async (c) => {
      return libraryList(c, "transactionalMessages", listCustomerIoTransactionalMessages);
    })
    .get("/actions", validateActionsQuery, async (c) => {
      const { kind, id } = c.req.valid("query");
      const list =
        kind === "broadcast"
          ? (input: { apiKey: string; region: CustomerIoRegion }) =>
              listCustomerIoBroadcastActions({ ...input, broadcastId: id })
          : kind === "campaign"
            ? (input: { apiKey: string; region: CustomerIoRegion }) =>
                listCustomerIoCampaignActions({ ...input, campaignId: id })
            : kind === "newsletter"
              ? (input: { apiKey: string; region: CustomerIoRegion }) =>
                  listCustomerIoNewsletterActions({ ...input, newsletterId: id })
              : (input: { apiKey: string; region: CustomerIoRegion }) =>
                  listCustomerIoTransactionalActions({ ...input, transactionalMessageId: id });
      return libraryList(c, "actions", list);
    })
    .put("/", validateUpsertBody, async (c) => {
      if (!canWriteCustomerIo(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      const localOrganizationId = c.var.auth.organization.localOrganizationId;
      const workosUserId = c.var.auth.user.workosUserId;
      const { region, apiKey } = c.req.valid("json");
      const trimmedApiKey = apiKey?.trim() ?? "";
      const statusResult = await getCustomerIoPipesConnectionStatus({
        localOrganizationId,
        workosUserId,
      });
      if (isErr(statusResult)) {
        return mapCustomerIoError(c, statusResult.error);
      }
      if (!statusResult.value.connected && !trimmedApiKey) {
        return badRequestResponse(
          c,
          "customer_io_api_key_required",
          "Paste a Customer.io App API key to connect.",
        );
      }

      let apiKeyToPing = trimmedApiKey;
      if (!apiKeyToPing) {
        const storedKey = await loadCustomerIoPipesApiKey({
          localOrganizationId,
          workosUserId,
        });
        if (isErr(storedKey)) {
          return mapCustomerIoError(c, storedKey.error);
        }
        apiKeyToPing = storedKey.value;
      }

      const ping = await pingCustomerIoCredentials({
        apiKey: apiKeyToPing,
        region,
      });
      if (isErr(ping)) {
        return mapCustomerIoError(c, ping.error);
      }

      if (trimmedApiKey) {
        const keyResult = await saveCustomerIoPipesApiKey({
          localOrganizationId,
          workosUserId,
          apiKey: trimmedApiKey,
        });
        if (isErr(keyResult)) {
          return mapCustomerIoError(c, keyResult.error);
        }
      }

      const result = await upsertCustomerIoConnectionSettings({
        localOrganizationId,
        workosUserId,
        region,
      });
      if (isErr(result)) {
        return badRequestResponse(c, result.error.code, result.error.message);
      }

      if (trimmedApiKey) {
        const logKeySaved = statusResult.value.connected
          ? enqueueIntegrationCredentialRotatedActivity
          : enqueueIntegrationConnectedActivity;
        await logKeySaved({
          ...sessionActivityActor(c.var.auth.user.localUserId),
          connectionId: "customer_io",
          integrationKind: "customer_io",
          organizationId: c.var.auth.organization.localOrganizationId,
        });
      }

      return c.json({ customerIo: result.value }, 200);
    })
    .delete("/", async (c) => {
      if (!canWriteCustomerIo(c.var.auth.membership.role)) {
        return forbiddenResponse(c, "forbidden");
      }

      await deleteCustomerIoConnectionSettings({
        localOrganizationId: c.var.auth.organization.localOrganizationId,
        workosUserId: c.var.auth.user.workosUserId,
      });
      return c.body(null, 204);
    });
}
