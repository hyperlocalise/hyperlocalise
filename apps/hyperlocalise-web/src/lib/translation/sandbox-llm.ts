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
import { toVercelAiGatewayModelId } from "@/lib/providers/shared/vercel-ai-gateway-model-id";
import { deeplBaseUrl } from "@/lib/providers/machine-translation/own-key-engine-client";
import {
  isMachineTranslationProvider,
  machineTranslationModelId,
  ownKeyMachineTranslationChoice,
  type OwnKeyMachineTranslationProvider,
} from "@/lib/providers/shared/model-preferences";
import { laraEngines, laraModelId, type LaraEngineId } from "@/lib/providers/lara/lara-engines";
import { hyperlocaliseAgentModelId } from "@/lib/agent-runtime/loops/model-id";

export const sandboxOpenAiApiKeyEnv = "OPENAI_API_KEY";
export const sandboxAiGatewayApiKeyEnv = "AI_GATEWAY_API_KEY";
export const sandboxAiGatewayBaseUrlEnv = "AI_GATEWAY_BASE_URL";
export const sandboxLaraAccessKeyIdEnv = "LARA_ACCESS_KEY_ID";
export const sandboxLaraAccessKeySecretEnv = "LARA_ACCESS_KEY_SECRET";

export const sandboxByokProviders = ["openai", "anthropic", "gemini", "groq", "mistral"] as const;

export type SandboxByokProvider = (typeof sandboxByokProviders)[number];
export type SandboxLlmProvider = SandboxByokProvider | "ai_gateway";

export type SandboxTranslationEnvSource = {
  OPENAI_API_KEY?: string | undefined;
  AI_GATEWAY_API_KEY?: string | undefined;
  AI_GATEWAY_BASE_URL?: string | undefined;
  LARA_ACCESS_KEY_ID?: string | undefined;
  LARA_ACCESS_KEY_SECRET?: string | undefined;
};

export type SandboxLlmCredential =
  | { managed: true; provider: SandboxByokProvider; model: string }
  | {
      managed?: false;
      provider: SandboxByokProvider;
      apiKey: string;
      model: string;
    };

/** Lara, a machine translation engine that runs on Hyperlocalise's account and takes no prompt. */
export type SandboxLara = {
  managed: true;
  provider: "lara";
  engineId: LaraEngineId;
};

/** DeepL or Google Translate, on the workspace's own key. */
export type SandboxOwnKeyEngine = {
  managed: false;
  provider: OwnKeyMachineTranslationProvider;
  apiKey: string;
};

/** What `hl run` translates with. Null, where allowed, is the managed default LLM. */
export type SandboxMachineTranslation = SandboxLara | SandboxOwnKeyEngine;
export type SandboxByokCredential = SandboxLlmCredential | SandboxMachineTranslation;

export function isSandboxMachineTranslation(
  credential: SandboxByokCredential | null | undefined,
): credential is SandboxMachineTranslation {
  return Boolean(credential && isMachineTranslationProvider(credential.provider));
}

/** The Lara engine a run translates with, or null when it runs on anything else. */
export function sandboxLaraEngineId(
  credential: SandboxByokCredential | null | undefined,
): LaraEngineId | null {
  return credential?.provider === "lara" ? credential.engineId : null;
}

/** How jobs and the activity log name the engine of a run, and who pays for it. */
export function sandboxMachineTranslationModel(credential: SandboxMachineTranslation) {
  return credential.provider === "lara"
    ? { modelId: laraModelId(credential.engineId), credentialSource: "gateway" as const }
    : {
        modelId: machineTranslationModelId(ownKeyMachineTranslationChoice(credential.provider)),
        credentialSource: "byok" as const,
      };
}

export type SandboxLlmProfile = {
  provider: SandboxLlmProvider;
  model: string;
};

export const sandboxApiKeyEnvByByokProvider = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  gemini: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY",
  mistral: "MISTRAL_API_KEY",
} as const satisfies Record<SandboxByokProvider, string>;

function readEnvValue(source: object, key: keyof SandboxTranslationEnvSource): string | undefined {
  const value = (source as SandboxTranslationEnvSource)[key];
  return typeof value === "string" ? value : undefined;
}

function trimEnvValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function resolveSandboxLlmProfile(
  source: object,
  byok?: SandboxLlmCredential | null,
): SandboxLlmProfile {
  if (byok && !byok.managed) {
    return {
      provider: byok.provider,
      model: byok.model,
    };
  }

  if (trimEnvValue(readEnvValue(source, "AI_GATEWAY_API_KEY"))) {
    return {
      provider: "ai_gateway",
      model: byok ? toVercelAiGatewayModelId(byok) : `openai/${hyperlocaliseAgentModelId}`,
    };
  }

  if (byok && byok.provider !== "openai") throw new Error("Managed model requires AI Gateway");
  return {
    provider: "openai",
    model: byok?.model ?? hyperlocaliseAgentModelId,
  };
}

/** The variables `hl` reads a workspace's engine keys from. */
const sandboxOwnKeyEngineEnv = {
  deepl: "DEEPL_API_KEY",
  google_translate: "GOOGLE_TRANSLATE_API_KEY",
} as const satisfies Record<OwnKeyMachineTranslationProvider, string>;

/**
 * An `hl` MT profile. It is named after our provider, which `hl` prints when a request fails (see
 * `rejectedKeyProvider`).
 */
function mtProfileLines(engine: SandboxMachineTranslation): string[] {
  if (engine.provider === "lara") {
    const { reasoningEffort } = laraEngines[engine.engineId];
    return [
      "    lara:",
      "      provider: lara",
      `      access_key_id_env: ${sandboxLaraAccessKeyIdEnv}`,
      `      access_key_secret_env: ${sandboxLaraAccessKeySecretEnv}`,
      "      no_trace: true",
      ...(reasoningEffort ? [`      reasoning_effort: ${reasoningEffort}`] : []),
    ];
  }
  return [
    `    ${engine.provider}:`,
    `      provider: ${engine.provider === "deepl" ? "deepl" : "google"}`,
    `      api_key_env: ${sandboxOwnKeyEngineEnv[engine.provider]}`,
    ...(engine.provider === "deepl" ? [`      base_url: ${deeplBaseUrl(engine.apiKey)}`] : []),
  ];
}

/**
 * The part of a sandbox `i18n.yml` that says what translates. For a machine translation engine it
 * names the environment variables of the key, never the key. Lara is asked not to keep the text or
 * learn from it.
 */
export function sandboxTranslationConfigLines(
  source: object,
  byok: SandboxByokCredential | null | undefined,
  prompts: { system: string; user: string },
): string[] {
  if (isSandboxMachineTranslation(byok)) {
    return [
      // `hl` refuses a config without a default LLM profile. The translation default below sends
      // every string to the engine, so nothing calls this one, and the run has no LLM key either.
      "llm:",
      "  profiles:",
      "    default:",
      "      provider: openai",
      "      model: unused",
      "      prompt: unused",
      "",
      "translation:",
      "  default:",
      "    type: mt",
      `    profile: ${byok.provider}`,
      "",
      "mt:",
      "  profiles:",
      ...mtProfileLines(byok),
    ];
  }
  const llmProfile = resolveSandboxLlmProfile(source, byok);
  return [
    "llm:",
    "  profiles:",
    "    default:",
    `      provider: ${llmProfile.provider}`,
    `      model: ${llmProfile.model}`,
    `      system_prompt: ${JSON.stringify(prompts.system)}`,
    `      user_prompt: ${JSON.stringify(prompts.user)}`,
  ];
}

export function resolveSandboxTranslationEnv(
  source: object,
  byok?: SandboxByokCredential | null,
): Record<string, string> {
  if (byok?.provider === "deepl" || byok?.provider === "google_translate") {
    return { [sandboxOwnKeyEngineEnv[byok.provider]]: byok.apiKey };
  }

  if (byok?.provider === "lara") {
    const accessKeyId = trimEnvValue(readEnvValue(source, "LARA_ACCESS_KEY_ID"));
    const accessKeySecret = trimEnvValue(readEnvValue(source, "LARA_ACCESS_KEY_SECRET"));
    if (!accessKeyId || !accessKeySecret) {
      throw new Error("LARA_ACCESS_KEY_ID and LARA_ACCESS_KEY_SECRET are not configured");
    }
    return {
      [sandboxLaraAccessKeyIdEnv]: accessKeyId,
      [sandboxLaraAccessKeySecretEnv]: accessKeySecret,
    };
  }

  if (byok && !byok.managed) {
    const apiKey = trimEnvValue(byok.apiKey);
    if (!apiKey) {
      throw new Error("organization provider credential is incomplete");
    }

    return {
      [sandboxApiKeyEnvByByokProvider[byok.provider]]: apiKey,
    };
  }

  const openaiApiKey = trimEnvValue(readEnvValue(source, "OPENAI_API_KEY"));
  const aiGatewayApiKey = trimEnvValue(readEnvValue(source, "AI_GATEWAY_API_KEY"));
  const aiGatewayBaseUrl = trimEnvValue(readEnvValue(source, "AI_GATEWAY_BASE_URL"));

  if (!openaiApiKey && !aiGatewayApiKey) {
    throw new Error("OPENAI_API_KEY or AI_GATEWAY_API_KEY is not configured");
  }

  return {
    ...(openaiApiKey ? { [sandboxOpenAiApiKeyEnv]: openaiApiKey } : {}),
    ...(aiGatewayApiKey ? { [sandboxAiGatewayApiKeyEnv]: aiGatewayApiKey } : {}),
    ...(aiGatewayBaseUrl ? { [sandboxAiGatewayBaseUrlEnv]: aiGatewayBaseUrl } : {}),
  };
}
