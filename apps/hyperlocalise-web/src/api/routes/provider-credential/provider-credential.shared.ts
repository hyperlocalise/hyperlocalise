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
import type { FlagAuth } from "@/api/middleware/workspace-feature-flag";
import { modelSettings } from "@/lib/providers/model-preferences";
import type { ApiAuthContext } from "@/api/auth/workos";
import { hasCapability } from "@/api/auth/policy";
import { isWorkspaceFeatureFlagEnabled } from "@/api/middleware/workspace-feature-flag";
import { badRequestResponse, type JsonContext } from "@/api/response.schema";
import { workspaceLaraThinkFlag, workspaceLaraTranslationFlag } from "@/lib/flags/workspace-flags";
import { isLaraThink } from "@/lib/providers/lara/lara-engines";
import {
  isMachineTranslationChoice,
  managedMachineTranslationEngines,
  MAX_LANGUAGE_MODELS,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";

export function invalidProviderCredentialPayloadResponse(c: { json: JsonContext["json"] }) {
  return c.json({ error: "invalid_provider_credential_payload" }, 400);
}

export function forbiddenResponse(c: { json: JsonContext["json"] }) {
  return c.json({ error: "forbidden" }, 403);
}

export function providerCredentialNotFoundResponse(c: { json: JsonContext["json"] }) {
  return c.json({ error: "provider_credential_not_found" }, 404);
}

export function providerInUseResponse(c: Parameters<typeof badRequestResponse>[0]) {
  return badRequestResponse(
    c,
    "provider_in_use",
    "Change model defaults before disconnecting this provider.",
  );
}

export function tooManyLanguageModelsResponse(c: Parameters<typeof badRequestResponse>[0]) {
  return badRequestResponse(
    c,
    "too_many_language_models",
    `At most ${MAX_LANGUAGE_MODELS} languages can have their own model.`,
  );
}

export function invalidProviderModelResponse(c: { json: JsonContext["json"] }) {
  return c.json({ error: "invalid_provider_model" }, 400);
}

/** The machine translation engines a workspace can choose: none, Lara, or Lara and Lara Think. */
export async function availableMachineTranslationEngines(auth: FlagAuth) {
  const [lara, think] = await Promise.all([
    isWorkspaceFeatureFlagEnabled(workspaceLaraTranslationFlag, auth),
    isWorkspaceFeatureFlagEnabled(workspaceLaraThinkFlag, auth),
  ]);
  return managedMachineTranslationEngines.filter(({ id }) => lara && (think || !isLaraThink(id)));
}

/**
 * Whether a choice is a machine translation engine that the workspace cannot choose. An engine on
 * its own key is open to every workspace: `setModelPreference` checks that the key is there.
 */
export async function isUnavailableEngine(choice: ModelChoice, auth: FlagAuth) {
  if (!isMachineTranslationChoice(choice) || choice.source === "byok") return false;
  const engines = await availableMachineTranslationEngines(auth);
  return !engines.some(({ id }) => id === choice.id);
}

/** The models a workspace has set and can choose from. Only people who manage keys see which key. */
export async function readWorkspaceModels({
  organizationId,
  auth,
  canManage,
}: {
  organizationId: string;
  auth: FlagAuth;
  canManage: boolean;
}) {
  const { preferences, connections, engineConnections } = await modelSettings(organizationId);
  return {
    canManage,
    preferences,
    // Empty when the workspace cannot choose one, so no picker lists it.
    machineTranslationEngines: await availableMachineTranslationEngines(auth),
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
  };
}

/** The workspace cannot choose this machine translation engine yet. */
export function machineTranslationUnavailableResponse(c: { json: JsonContext["json"] }) {
  return c.json(
    {
      error: "machine_translation_unavailable",
      message: "Machine translation is not available in this workspace",
    },
    403,
  );
}

export function providerValidationFailedResponse(
  c: { json: JsonContext["json"] },
  message: string,
) {
  return c.json(
    {
      error: "provider_validation_failed",
      message,
    },
    422,
  );
}

export function isProviderCredentialReadAllowed(role: ApiAuthContext["membership"]["role"]) {
  return hasCapability(role, "provider_credentials:read");
}

export function isProviderCredentialMutationAllowed(role: ApiAuthContext["membership"]["role"]) {
  return hasCapability(role, "provider_credentials:write");
}
