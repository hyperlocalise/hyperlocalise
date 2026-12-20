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
import { llmProviderSchema, isSupportedModelForProvider } from "./catalog";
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
export const preferencesSchema = z.record(z.enum(capabilities), modelChoiceSchema);
export type ModelPreferences = Record<ModelCapability, ModelChoice>;
export function initialPreferences(model: ModelChoice = defaultChoice): ModelPreferences {
  return { translation: model, ask: model, coding: model, proofreading: defaultChoice };
}
export function choiceKey(m: ModelChoice) {
  return [m.source, m.provider, m.id].join(":");
}
export function gatewayId(m: ModelChoice) {
  return toVercelAiGatewayModelId({ provider: m.provider, model: m.id });
}
