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

import type { LlmProvider } from "@/lib/database/types";
import { curatedOpenAiNativeModels } from "@/lib/providers/shared/vercel-ai-gateway-openai-models";

export const curatedLlmProviders = [
  "openai",
  "anthropic",
  "gemini",
  "groq",
  "mistral",
] as const satisfies readonly LlmProvider[];

export const llmProviderSchema = z.enum(curatedLlmProviders);

export const llmProviderContentEditoralog = {
  openai: {
    label: "OpenAI",
    models: curatedOpenAiNativeModels,
  },
  anthropic: {
    label: "Anthropic",
    models: [
      "claude-opus-5-5",
      "claude-opus-5",
      "claude-sonnet-5",
      "claude-sonnet-4-6",
      "claude-opus-4-8",
      "claude-opus-4-7",
      "claude-opus-4-6",
      "claude-haiku-4-5",
      "claude-sonnet-4-5",
      "claude-opus-4-5",
    ],
  },
  gemini: {
    label: "Gemini",
    models: [
      "gemini-4-neon",
      "gemini-4-carbon",
      "gemini-4-argon",
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.7-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-pro-preview",
      "gemini-3.1-flash-lite",
      "gemini-3-flash",
      "gemini-3-pro-preview",
      "gemini-2.5-pro",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
    ],
  },
  groq: {
    label: "Groq",
    models: ["llama-3.1-8b-instant", "llama-3.3-70b-versatile"],
  },
  mistral: {
    label: "Mistral",
    models: ["mistral-small-latest", "mistral-large-latest"],
  },
} as const satisfies Record<LlmProvider, { label: string; models: readonly string[] }>;

export const defaultModelByProvider = Object.fromEntries(
  Object.entries(llmProviderContentEditoralog).map(([provider, config]) => [
    provider,
    config.models[0],
  ]),
) as Record<LlmProvider, string>;

/**
 * Providers whose catalog models all take image input. Groq's Llama models and Mistral's are
 * treated as text only: a request with an image part fails there.
 */
const imageInputProviders = new Set<LlmProvider>(["openai", "anthropic", "gemini"]);

/** Whether a workspace's own model (BYOK) can be sent an image, such as a bound screenshot. */
export function providerModelAcceptsImages(provider: LlmProvider, model: string) {
  return imageInputProviders.has(provider) && isSupportedModelForProvider(provider, model);
}

export function isSupportedModelForProvider(provider: LlmProvider, model: string) {
  return (llmProviderContentEditoralog[provider].models as readonly string[]).includes(model);
}
