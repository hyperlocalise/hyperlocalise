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
import {
  deleteProviderCredentialQuerySchema,
  preferenceSchema,
  updateEngineKeyBodySchema,
} from "@/api/routes/provider-credential/provider-credential.schema";
import {
  isUnavailableEngine,
  readWorkspaceModels,
} from "@/api/routes/provider-credential/provider-credential.shared";
import { hasCapability } from "@/api/auth/policy";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { enqueueIntegrationDisconnectedActivity } from "@/lib/activity-log/integration-events";
import type { LlmProvider, OrganizationMembershipRole } from "@/lib/database/types";
import { memberFlagAuth } from "@/lib/flags/member-flag-auth";
import { fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";
import {
  connectMachineTranslationKey,
  disconnectMachineTranslationKey,
} from "@/lib/providers/credentials/organization-machine-translation-keys";
import {
  deleteOrganizationProviderCredential,
  upsertOrganizationProviderCredential,
} from "@/lib/providers/credentials/organization-provider-credentials";
import { translateWithEngine } from "@/lib/providers/go-svc-engine-translation";
import { setModelPreference } from "@/lib/providers/model-preferences";
import { defaultModelByProvider, llmProviderSchema } from "@/lib/providers/shared/catalog";
import {
  isMachineTranslationProvider,
  MAX_LANGUAGE_MODELS,
} from "@/lib/providers/shared/model-preferences";

/**
 * The AI engine settings that go-svc's routes hand to this app, which holds the key that encrypts
 * the providers' keys and checks them with the provider. go-svc has already checked that the member
 * may read or change them, and `organizationId`, `userId` and `role` come from go-svc, never from
 * the client.
 */
type Caller = { organizationId: string; userId: string; role: OrganizationMembershipRole };

/** As `updateProviderCredentialBodySchema`. */
const MAX_KEY_LENGTH = 4096;

const asText = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const notFound = () => fail(404, "provider_credential_not_found", "No key is connected");
const invalidKey = () =>
  fail(400, "invalid_provider_credential_payload", "Choose a provider and enter its API key.");
const inUse = () =>
  fail(400, "provider_in_use", "Change model defaults before disconnecting this provider.");
const refused = (
  message = "Couldn't check this key with the provider. Check the key and try again.",
) => fail(422, "provider_validation_failed", message);

export async function runGoSvcAiEngineAction(
  action: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  // The eval worker translates for a run, which outlives the person who started it.
  if (action === "translate") return translateWithEngine(payload);
  const caller = {
    organizationId: asText(payload.organizationId),
    userId: asText(payload.userId),
    role: asText(payload.role) as OrganizationMembershipRole,
  };
  if (!caller.organizationId || !caller.userId) {
    return fail(400, "invalid_request_body", "organization and user are required");
  }
  switch (action) {
    case "read_models":
      return readModels(caller);
    case "set_model":
      return setModel(caller, payload.body);
    case "connect_key":
      return connectKey(caller, payload);
    case "disconnect_key":
      return disconnectKey(caller, payload);
    default:
      return fail(400, "unknown_ai_engine_action", "Unknown AI engine action");
  }
}

async function readModels(caller: Caller): Promise<ActionResult> {
  const auth = await memberFlagAuth(caller);
  if (!auth) return fail(404, "workspace_not_found", "Workspace not found");
  return ok({
    models: await readWorkspaceModels({
      organizationId: caller.organizationId,
      auth,
      canManage: hasCapability(caller.role, "provider_credentials:write"),
    }),
  });
}

async function setModel(caller: Caller, body: unknown): Promise<ActionResult> {
  const update = preferenceSchema.safeParse(body);
  if (!update.success) return fail(400, "invalid_provider_model", "Choose another model.");
  if (update.data.choice) {
    const auth = await memberFlagAuth(caller);
    if (!auth || (await isUnavailableEngine(update.data.choice, auth))) {
      return fail(
        403,
        "machine_translation_unavailable",
        "Machine translation is not available in this workspace",
      );
    }
  }
  const saved = await setModelPreference(caller.organizationId, update.data);
  if (saved.ok) return ok({ preferences: saved.value });
  return saved.error.code === "too_many_language_models"
    ? fail(
        400,
        "too_many_language_models",
        `At most ${MAX_LANGUAGE_MODELS} languages can have their own model.`,
      )
    : notFound();
}

async function connectKey(
  { organizationId, userId }: Caller,
  { provider, apiKey }: Record<string, unknown>,
): Promise<ActionResult> {
  const engine = updateEngineKeyBodySchema.safeParse({ provider, apiKey });
  if (engine.success) {
    const connected = await connectMachineTranslationKey({
      organizationId,
      userId,
      ...engine.data,
    });
    return connected.ok
      ? ok({ connected: true })
      : refused(
          connected.error.code === "key_refused" ? "The provider refused this key." : undefined,
        );
  }
  const llm = llmProviderSchema.safeParse(provider);
  const key = asText(apiKey);
  if (!llm.success || !key || key.length > MAX_KEY_LENGTH) return invalidKey();
  return connectLlmKey({ organizationId, userId, provider: llm.data, apiKey: key });
}

async function connectLlmKey(input: {
  organizationId: string;
  userId: string;
  provider: LlmProvider;
  apiKey: string;
}): Promise<ActionResult> {
  try {
    await upsertOrganizationProviderCredential({
      ...input,
      defaultModel: defaultModelByProvider[input.provider],
    });
    return ok({ connected: true });
  } catch {
    return refused();
  }
}

async function disconnectKey(
  caller: Caller,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const { organizationId, userId, role } = caller;
  const name = asText(payload.provider);
  if (isMachineTranslationProvider(name) && name !== "lara") {
    const result = await disconnectMachineTranslationKey({
      organizationId,
      userId,
      provider: name,
    });
    if (result.ok) return ok({ connected: false });
    return result.error.code === "provider_in_use" ? inUse() : notFound();
  }
  const parsed = deleteProviderCredentialQuerySchema.safeParse({ provider: name });
  if (!parsed.success) return invalidKey();
  const { provider } = parsed.data;
  try {
    if (!(await deleteOrganizationProviderCredential({ organizationId, role, provider }))) {
      return notFound();
    }
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "provider_in_use") return inUse();
    if (code === "forbidden") return fail(403, "forbidden", "Insufficient permissions");
    throw error;
  }
  await enqueueIntegrationDisconnectedActivity({
    ...sessionActivityActor(userId),
    connectionId: `${organizationId}:${provider}`,
    integrationKind: provider,
    organizationId,
  });
  return ok({ connected: false });
}
