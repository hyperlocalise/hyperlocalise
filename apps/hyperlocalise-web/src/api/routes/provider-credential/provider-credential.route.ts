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
import { isJobCreateAllowed } from "@/api/auth/capability-guards";
import { modelSettings, setModelPreference } from "@/lib/providers/model-preferences";
import { Hono } from "hono";
import { validator } from "hono/validator";

import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import {
  enqueueIntegrationCredentialRevealedActivity,
  enqueueIntegrationDisconnectedActivity,
} from "@/lib/activity-log/integration-events";
import {
  connectMachineTranslationKey,
  disconnectMachineTranslationKey,
} from "@/lib/providers/credentials/organization-machine-translation-keys";
import {
  deleteOrganizationProviderCredential,
  listOrganizationProviderCredentialSummaries,
  revealOrganizationProviderCredential,
  upsertOrganizationProviderCredential,
} from "@/lib/providers/credentials/organization-provider-credentials";

import {
  deleteEngineKeyQuerySchema,
  preferenceSchema,
  deleteProviderCredentialQuerySchema,
  revealProviderCredentialBodySchema,
  updateEngineKeyBodySchema,
  updateProviderCredentialBodySchema,
} from "./provider-credential.schema";
import {
  availableMachineTranslationEngines,
  forbiddenResponse,
  invalidProviderCredentialPayloadResponse,
  invalidProviderModelResponse,
  tooManyLanguageModelsResponse,
  isProviderCredentialMutationAllowed,
  isProviderCredentialReadAllowed,
  isUnavailableEngine,
  machineTranslationUnavailableResponse,
  providerCredentialNotFoundResponse,
  providerInUseResponse,
  providerValidationFailedResponse,
} from "./provider-credential.shared";

const validateUpdateProviderCredentialBody = validator("json", (value, c) => {
  const parsed = updateProviderCredentialBodySchema.safeParse(value);
  if (!parsed.success) {
    return invalidProviderCredentialPayloadResponse(c);
  }

  return parsed.data;
});

const validateRevealProviderCredentialBody = validator("json", (value, c) => {
  const parsed = revealProviderCredentialBodySchema.safeParse(value);
  if (!parsed.success) {
    return invalidProviderCredentialPayloadResponse(c);
  }

  return parsed.data;
});

const validateDeleteProviderCredentialQuery = validator("query", (value, c) => {
  const parsed = deleteProviderCredentialQuerySchema.safeParse(value);
  if (!parsed.success) {
    return invalidProviderCredentialPayloadResponse(c);
  }

  return parsed.data;
});

export function createProviderCredentialRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/models", async (c) => {
      const role = c.var.auth.membership.role;
      const canManage = isProviderCredentialMutationAllowed(role);
      if (!isJobCreateAllowed(role) && !canManage && !isProviderCredentialReadAllowed(role))
        return forbiddenResponse(c);
      const { preferences, connections, engineConnections } = await modelSettings(
        c.var.auth.organization.localOrganizationId,
      );
      return c.json(
        {
          models: {
            canManage,
            preferences,
            // Empty when the workspace cannot choose one, so no picker lists it.
            machineTranslationEngines: await availableMachineTranslationEngines(c.var.auth),
            connections: connections.map(({ provider, maskedApiKeySuffix, lastValidatedAt }) => ({
              provider,
              ...(canManage ? { maskedApiKeySuffix, lastValidatedAt } : {}),
            })),
            /** Machine translation engines on the workspace's own keys. */
            engineConnections: engineConnections.map(
              ({ provider, maskedApiKeySuffix, lastValidatedAt }) => ({
                provider,
                ...(canManage ? { maskedApiKeySuffix, lastValidatedAt } : {}),
              }),
            ),
          },
        },
        200,
      );
    })
    .put(
      "/models",
      validator("json", (v, c) => {
        const parsed = preferenceSchema.safeParse(v);
        if (!parsed.success) return invalidProviderModelResponse(c);
        return parsed.data;
      }),
      async (c) => {
        if (!isProviderCredentialMutationAllowed(c.var.auth.membership.role))
          return forbiddenResponse(c);
        const update = c.req.valid("json");
        if (update.choice && (await isUnavailableEngine(update.choice, c.var.auth)))
          return machineTranslationUnavailableResponse(c);
        const saved = await setModelPreference(c.var.auth.organization.localOrganizationId, update);
        if (!saved.ok)
          return saved.error.code === "too_many_language_models"
            ? tooManyLanguageModelsResponse(c)
            : providerCredentialNotFoundResponse(c);
        return c.json({ preferences: saved.value }, 200);
      },
    )
    .put(
      "/engines",
      validator("json", (value, c) => {
        const parsed = updateEngineKeyBodySchema.safeParse(value);
        return parsed.success ? parsed.data : invalidProviderCredentialPayloadResponse(c);
      }),
      async (c) => {
        if (!isProviderCredentialMutationAllowed(c.var.auth.membership.role))
          return forbiddenResponse(c);
        const connected = await connectMachineTranslationKey({
          organizationId: c.var.auth.organization.localOrganizationId,
          userId: c.var.auth.user.localUserId,
          ...c.req.valid("json"),
        });
        if (!connected.ok) return providerValidationFailedResponse(c, connected.error.code);
        return c.body(null, 204);
      },
    )
    .delete(
      "/engines",
      validator("query", (value, c) => {
        const parsed = deleteEngineKeyQuerySchema.safeParse(value);
        return parsed.success ? parsed.data : invalidProviderCredentialPayloadResponse(c);
      }),
      async (c) => {
        if (!isProviderCredentialMutationAllowed(c.var.auth.membership.role))
          return forbiddenResponse(c);
        const disconnected = await disconnectMachineTranslationKey({
          organizationId: c.var.auth.organization.localOrganizationId,
          userId: c.var.auth.user.localUserId,
          provider: c.req.valid("query").provider,
        });
        if (disconnected.ok) return c.body(null, 204);
        return disconnected.error.code === "provider_in_use"
          ? providerInUseResponse(c)
          : providerCredentialNotFoundResponse(c);
      },
    )
    .get("/", async (c) => {
      if (!isProviderCredentialReadAllowed(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }

      const providerCredentials = await listOrganizationProviderCredentialSummaries(
        c.var.auth.organization.localOrganizationId,
      );

      return c.json(
        {
          providerCredentials,
          providerCredential: providerCredentials[0] ?? null,
        },
        200,
      );
    })
    .put("/", validateUpdateProviderCredentialBody, async (c) => {
      if (!isProviderCredentialMutationAllowed(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }

      const payload = c.req.valid("json");

      try {
        const { credential: providerCredential } = await upsertOrganizationProviderCredential({
          organizationId: c.var.auth.organization.localOrganizationId,
          userId: c.var.auth.user.localUserId,
          provider: payload.provider,
          apiKey: payload.apiKey,
          defaultModel: payload.defaultModel,
        });

        return c.json({ providerCredential }, 200);
      } catch (error) {
        const message = error instanceof Error ? error.message : "provider_validation_failed";

        if (message === "unsupported_provider_model") {
          return invalidProviderModelResponse(c);
        }

        return providerValidationFailedResponse(c, message);
      }
    })
    .post("/reveal", validateRevealProviderCredentialBody, async (c) => {
      try {
        const revealedCredential = await revealOrganizationProviderCredential({
          organizationId: c.var.auth.organization.localOrganizationId,
          role: c.var.auth.membership.role,
        });

        if (!revealedCredential) {
          return providerCredentialNotFoundResponse(c);
        }

        await enqueueIntegrationCredentialRevealedActivity({
          ...sessionActivityActor(c.var.auth.user.localUserId),
          connectionId: `${c.var.auth.organization.localOrganizationId}:${revealedCredential.summary.provider}`,
          integrationKind: revealedCredential.summary.provider,
          organizationId: c.var.auth.organization.localOrganizationId,
        });

        return c.json({ providerCredential: revealedCredential }, 200);
      } catch (error) {
        if (error instanceof Error && error.message === "forbidden") {
          return forbiddenResponse(c);
        }

        throw error;
      }
    })
    .delete("/", validateDeleteProviderCredentialQuery, async (c) => {
      if (!isProviderCredentialMutationAllowed(c.var.auth.membership.role)) {
        return forbiddenResponse(c);
      }

      const { provider } = c.req.valid("query");

      try {
        const deleted = await deleteOrganizationProviderCredential({
          organizationId: c.var.auth.organization.localOrganizationId,
          role: c.var.auth.membership.role,
          provider,
        });

        if (!deleted) {
          return providerCredentialNotFoundResponse(c);
        }

        await enqueueIntegrationDisconnectedActivity({
          ...sessionActivityActor(c.var.auth.user.localUserId),
          connectionId: `${c.var.auth.organization.localOrganizationId}:${provider}`,
          integrationKind: provider,
          organizationId: c.var.auth.organization.localOrganizationId,
        });

        return c.body(null, 204);
      } catch (error) {
        if (error instanceof Error && error.message === "provider_in_use")
          return providerInUseResponse(c);
        if (error instanceof Error && error.message === "forbidden") {
          return forbiddenResponse(c);
        }

        throw error;
      }
    });
}

export const providerCredentialRoutes = createProviderCredentialRoutes();
