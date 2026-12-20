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
import { z } from "zod";
import { hyperlocaliseAgentModelId } from "@/lib/agent-runtime/loops/model-id";
import { defaultModelByProvider, llmProviderSchema, isSupportedModelForProvider } from "./catalog";
import { toVercelAiGatewayModelId } from "./vercel-ai-gateway-model-id";

export const capabilities = ["translation", "ask", "coding", "proofreading"] as const;
export type ModelCapability = (typeof capabilities)[number];
export const managedModels = [
  { provider: "openai", id: hyperlocaliseAgentModelId },
  { provider: "openai", id: "gpt-6-astra" },
  { provider: "openai", id: "gpt-5.4-mini" },
  { provider: "anthropic", id: "claude-sonnet-4-6" },
] as const;

export const modelChoiceSchema = z
  .object({
    source: z.enum(["managed", "byok"]),
    provider: llmProviderSchema,
    id: z.string().min(1).max(128),
  })
  .strict()
  .refine((m) =>
    m.source === "managed"
      ? managedModels.some((item) => item.id === m.id && item.provider === m.provider)
      : isSupportedModelForProvider(m.provider, m.id),
  );
export type ModelChoice = z.infer<typeof modelChoiceSchema>;
export const defaultChoice: ModelChoice = { ...managedModels[0], source: "managed" };
export type ModelPreferences = Record<ModelCapability, ModelChoice>;
export function initialPreferences(model: ModelChoice = defaultChoice): ModelPreferences {
  return { translation: model, ask: model, coding: model, proofreading: defaultChoice };
}
/**
 * A workspace's own-key choice of that provider's default model, or the managed default when the
 * provider is not in the catalogue.
 */
function providerDefaultChoice(provider: unknown): ModelChoice {
  const parsedProvider = llmProviderSchema.safeParse(provider);
  if (!parsedProvider.success) return defaultChoice;
  const choice = modelChoiceSchema.safeParse({
    source: "byok",
    provider: parsedProvider.data,
    id: defaultModelByProvider[parsedProvider.data],
  });
  return choice.success ? choice.data : defaultChoice;
}

/**
 * A stored choice that still validates, or a fallback for one whose model left the catalogue or
 * the managed list. Own-key choices keep their key, so who pays does not change.
 */
export function validChoiceOr(stored: unknown, fallback: ModelChoice = defaultChoice): ModelChoice {
  const parsed = modelChoiceSchema.safeParse(stored);
  if (parsed.success) return parsed.data;
  if (stored && typeof stored === "object" && (stored as { source?: unknown }).source === "byok") {
    return providerDefaultChoice((stored as { provider?: unknown }).provider);
  }
  return fallback;
}

/** Stored preferences, each capability checked on its own so one stale model breaks nothing else. */
export function readPreferences(stored: unknown): ModelPreferences {
  const record =
    stored && typeof stored === "object" && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    capabilities.map((capability) => [capability, validChoiceOr(record[capability])]),
  ) as ModelPreferences;
}

export function choiceKey(m: ModelChoice) {
  return [m.source, m.provider, m.id].join(":");
}
export function gatewayId(m: ModelChoice) {
  return toVercelAiGatewayModelId({ provider: m.provider, model: m.id });
}
