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
import { storedPreferences } from "./model-preferences";
import {
  gatewayId,
  defaultChoice,
  isMachineTranslationChoice,
  type MachineTranslationChoice,
  type LlmCapability,
  type LlmModelChoice,
  type ModelCapability,
  type ModelChoice,
} from "./shared/model-preferences";
import { and, desc, eq } from "drizzle-orm";
import {
  MACHINE_TRANSLATION_NOT_SUPPORTED,
  MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE,
} from "@/lib/translation/translation-model-choice";

import { assertAiSwitchedOn } from "@/lib/ai/ai-policy";
import { db, schema } from "@/lib/database/client";
import type { LlmProvider } from "@/lib/database/types";
import {
  getManagedLanguageModel,
  hyperlocaliseManagedGatewayModelId,
  resolveProviderLanguageModel,
  type ResolvedAgentLanguageModel,
} from "@/lib/providers/language-model";
import { toVercelAiGatewayModelId } from "@/lib/providers/shared/vercel-ai-gateway-model-id";
import {
  decryptProviderCredential,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";

export type LoadedOrganizationProviderCredential =
  | {
      ok: true;
      managed?: LlmModelChoice;
      credential: {
        provider: LlmProvider;
        apiKey: string;
        model: string;
      } | null;
    }
  | {
      ok: false;
      code: "provider_credential_invalid";
      message: string;
    }
  | {
      /** Translation runs on a machine translation engine, so there is no LLM to load. */
      ok: false;
      code: typeof MACHINE_TRANSLATION_NOT_SUPPORTED;
      message: string;
      /** The engine translation is set to, for callers that can run it. */
      engine: MachineTranslationChoice;
    };

/** Whether this capability uses a workspace key, without decrypting it. */
export async function organizationHasOwnModelKey(
  organizationId: string,
  capability: ModelCapability = "ask",
): Promise<boolean> {
  const prefs = await storedPreferences(organizationId);
  if (prefs) return prefs[capability].source === "byok";
  if (capability === "proofreading") return false;
  const [credential] = await db
    .select({ id: schema.organizationLlmProviderCredentials.id })
    .from(schema.organizationLlmProviderCredentials)
    .where(eq(schema.organizationLlmProviderCredentials.organizationId, organizationId))
    .limit(1);

  return credential !== undefined;
}

/**
 * The workspace's most recently saved model key, or, with `provider`, its key for that provider.
 * Null when there is none. Refused when translation is set to a machine translation engine: callers
 * that can run one check the choice before asking for an LLM.
 */
export async function loadLatestOrganizationProviderCredential(
  organizationId: string,
  options?: { provider?: LlmProvider; capability?: ModelCapability; choice?: ModelChoice },
): Promise<LoadedOrganizationProviderCredential> {
  const capability = options?.capability ?? "translation";
  const model =
    options?.choice ??
    (options?.provider ? undefined : (await storedPreferences(organizationId))?.[capability]);
  if (model && isMachineTranslationChoice(model))
    return {
      ok: false,
      code: MACHINE_TRANSLATION_NOT_SUPPORTED,
      message: MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE,
      engine: model,
    };
  if (model?.source === "managed") return { ok: true, credential: null, managed: model };
  if (!model && !options?.provider && capability === "proofreading")
    return { ok: true, credential: null, managed: defaultChoice };
  const provider = model?.provider ?? options?.provider;
  const [credential] = await db
    .select({
      provider: schema.organizationLlmProviderCredentials.provider,
      defaultModel: schema.organizationLlmProviderCredentials.defaultModel,
      encryptionAlgorithm: schema.organizationLlmProviderCredentials.encryptionAlgorithm,
      ciphertext: schema.organizationLlmProviderCredentials.ciphertext,
      iv: schema.organizationLlmProviderCredentials.iv,
      authTag: schema.organizationLlmProviderCredentials.authTag,
      keyVersion: schema.organizationLlmProviderCredentials.keyVersion,
    })
    .from(schema.organizationLlmProviderCredentials)
    .where(
      and(
        eq(schema.organizationLlmProviderCredentials.organizationId, organizationId),
        provider ? eq(schema.organizationLlmProviderCredentials.provider, provider) : undefined,
      ),
    )
    .orderBy(desc(schema.organizationLlmProviderCredentials.updatedAt))
    .limit(1);

  if (!credential) {
    if (model)
      return {
        ok: false,
        code: "provider_credential_invalid",
        message: "translation_model_key_missing",
      };
    return { ok: true, credential: null };
  }

  if (
    !credential.defaultModel ||
    !credential.encryptionAlgorithm ||
    !credential.ciphertext ||
    !credential.iv ||
    !credential.authTag ||
    credential.keyVersion === null
  ) {
    return {
      ok: false,
      code: "provider_credential_invalid",
      message: "organization provider credential is incomplete",
    };
  }

  const apiKey = unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: credential.encryptionAlgorithm,
      keyVersion: credential.keyVersion,
      ciphertext: credential.ciphertext,
      iv: credential.iv,
      authTag: credential.authTag,
    }),
  );

  return {
    ok: true,
    credential: {
      provider: credential.provider,
      apiKey,
      model: model?.id ?? credential.defaultModel,
    },
  };
}

/**
 * The language model an agent runs on. Throws `AiDisabledError` when AI is switched off for the
 * workspace, or for `projectId` (null for work on no project).
 */
export async function resolveHyperlocaliseAgentLanguageModel(input?: {
  organizationId?: string;
  projectId: string | null;
  capability?: LlmCapability;
}): Promise<ResolvedAgentLanguageModel> {
  if (input?.organizationId) {
    await assertAiSwitchedOn({
      organizationId: input.organizationId,
      projectId: input.projectId,
    });
    const loaded = await loadLatestOrganizationProviderCredential(input.organizationId, {
      capability: input.capability ?? "ask",
    });
    if (!loaded.ok) {
      throw new Error(loaded.message);
    }

    if (loaded.managed) {
      const modelId = gatewayId(loaded.managed);
      return { model: modelId, modelId, source: "gateway" };
    }
    if (loaded.credential) {
      return {
        model: resolveProviderLanguageModel({
          provider: loaded.credential.provider,
          apiKey: loaded.credential.apiKey,
          model: loaded.credential.model,
        }),
        source: loaded.credential.provider,
        modelId: toVercelAiGatewayModelId({
          provider: loaded.credential.provider,
          model: loaded.credential.model,
        }),
      };
    }
  }

  return {
    model: getManagedLanguageModel(),
    source: "gateway",
    modelId: hyperlocaliseManagedGatewayModelId,
  };
}
