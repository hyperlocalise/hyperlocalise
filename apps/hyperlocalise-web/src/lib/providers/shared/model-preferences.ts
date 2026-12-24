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
import {
  defaultModelByProvider,
  isSupportedModelForProvider,
  llmProviderContentEditoralog,
  llmProviderSchema,
} from "./catalog";
import { toVercelAiGatewayModelId } from "./vercel-ai-gateway-model-id";

export const capabilities = ["translation", "ask", "coding", "proofreading"] as const;
export type ModelCapability = (typeof capabilities)[number];
/** Capabilities that always run on an LLM. Only translation can use a machine translation engine. */
export const llmCapabilities = ["ask", "coding", "proofreading"] as const;
export type LlmCapability = (typeof llmCapabilities)[number];
export const managedModels = [
  { provider: "openai", id: hyperlocaliseAgentModelId },
  { provider: "openai", id: "gpt-6-astra" },
  { provider: "openai", id: "gpt-5.4-mini" },
  { provider: "anthropic", id: "claude-sonnet-4-6" },
] as const;

/**
 * Machine translation engines that run on Hyperlocalise's account. An engine has no model to pick:
 * `id` names the variant, so another variant of a provider is one more entry here.
 */
export const managedMachineTranslationEngines = [
  { provider: "lara", id: "lara" },
  // Lara Think. What each id asks of Lara and is billed as is in `lara-engines.ts`.
  { provider: "lara", id: "lara-think-low" },
] as const;

/** Machine translation engines that run on the workspace's own account with the provider. */
export const ownKeyMachineTranslationEngines = [
  { provider: "deepl", id: "deepl" },
  { provider: "google_translate", id: "google-translate" },
] as const;

/** A choice of LLM, which every capability accepts. */
export const llmModelChoiceSchema = z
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
export type LlmModelChoice = z.infer<typeof llmModelChoiceSchema>;

const managedMachineTranslationChoiceSchema = z
  .object({
    source: z.literal("managed"),
    provider: z.enum(managedMachineTranslationEngines.map((engine) => engine.provider)),
    id: z.enum(managedMachineTranslationEngines.map((engine) => engine.id)),
  })
  .strict()
  .refine((m) =>
    managedMachineTranslationEngines.some(
      (engine) => engine.id === m.id && engine.provider === m.provider,
    ),
  );
/** An engine on Hyperlocalise's account: Lara. */
export type ManagedMachineTranslationChoice = z.infer<typeof managedMachineTranslationChoiceSchema>;

const ownKeyMachineTranslationChoiceSchema = z
  .object({
    source: z.literal("byok"),
    provider: z.enum(ownKeyMachineTranslationEngines.map((engine) => engine.provider)),
    id: z.enum(ownKeyMachineTranslationEngines.map((engine) => engine.id)),
  })
  .strict()
  .refine((m) =>
    ownKeyMachineTranslationEngines.some(
      (engine) => engine.id === m.id && engine.provider === m.provider,
    ),
  );
/** An engine on the workspace's own key. */
export type OwnKeyMachineTranslationChoice = z.infer<typeof ownKeyMachineTranslationChoiceSchema>;
export type OwnKeyMachineTranslationProvider = OwnKeyMachineTranslationChoice["provider"];

/** A choice of machine translation engine, which only translation accepts. */
export const machineTranslationChoiceSchema = z.union([
  managedMachineTranslationChoiceSchema,
  ownKeyMachineTranslationChoiceSchema,
]);
export type MachineTranslationChoice = z.infer<typeof machineTranslationChoiceSchema>;
export type MachineTranslationProvider = MachineTranslationChoice["provider"];

/** The choice of a provider's engine on the workspace's own key. Each provider has one. */
export function ownKeyMachineTranslationChoice(
  provider: OwnKeyMachineTranslationProvider,
): OwnKeyMachineTranslationChoice {
  const engine = ownKeyMachineTranslationEngines.find((item) => item.provider === provider)!;
  return { ...engine, source: "byok" };
}

const machineTranslationProviderLabels: Record<MachineTranslationProvider, string> = {
  lara: "Lara",
  deepl: "DeepL",
  google_translate: "Google Translate",
};

/** What a translation can run on: an LLM or a machine translation engine. */
export const modelChoiceSchema = z.union([llmModelChoiceSchema, machineTranslationChoiceSchema]);
export type ModelChoice = z.infer<typeof modelChoiceSchema>;

const machineTranslationProviders: ReadonlySet<string> = new Set(
  [...managedMachineTranslationEngines, ...ownKeyMachineTranslationEngines].map(
    (engine) => engine.provider,
  ),
);
export function isMachineTranslationProvider(
  provider: string,
): provider is MachineTranslationProvider {
  return machineTranslationProviders.has(provider);
}
/** Whether a choice runs on a machine translation engine, which takes no prompt, not on an LLM. */
export function isMachineTranslationChoice<T extends { provider: string }>(
  choice: T,
): choice is Extract<T, { provider: MachineTranslationProvider }> {
  return isMachineTranslationProvider(choice.provider);
}

/** How jobs, provenance and the activity log name an engine: a gateway model id's form. */
export function machineTranslationModelId(choice: MachineTranslationChoice): string {
  return `${choice.provider}/${choice.id}`;
}

export const defaultChoice: LlmModelChoice = { ...managedModels[0], source: "managed" };
export type ModelPreferences = { translation: ModelChoice } & Record<LlmCapability, LlmModelChoice>;
export function initialPreferences(model: LlmModelChoice = defaultChoice): ModelPreferences {
  return { translation: model, ask: model, coding: model, proofreading: defaultChoice };
}
/**
 * A workspace's own-key choice of that provider's default model, or the managed default when the
 * provider is not in the catalogue.
 */
function providerDefaultChoice(provider: unknown): LlmModelChoice {
  const parsedProvider = llmProviderSchema.safeParse(provider);
  if (!parsedProvider.success) return defaultChoice;
  const choice = llmModelChoiceSchema.safeParse({
    source: "byok",
    provider: parsedProvider.data,
    id: defaultModelByProvider[parsedProvider.data],
  });
  return choice.success ? choice.data : defaultChoice;
}

/**
 * A stored LLM choice that still validates, or a fallback for one whose model left the catalogue or
 * the managed list. Own-key choices keep their key, so who pays does not change.
 */
export function validChoiceOr(
  stored: unknown,
  fallback: LlmModelChoice = defaultChoice,
): LlmModelChoice {
  const parsed = llmModelChoiceSchema.safeParse(stored);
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
  const machineTranslation = machineTranslationChoiceSchema.safeParse(record.translation);
  return {
    translation: machineTranslation.success
      ? machineTranslation.data
      : validChoiceOr(record.translation),
    ask: validChoiceOr(record.ask),
    coding: validChoiceOr(record.coding),
    proofreading: validChoiceOr(record.proofreading),
  };
}

/** A change to one capability's preference. Only translation takes a machine translation engine. */
export type ModelPreferenceUpdate =
  | { capability: "translation"; choice: ModelChoice }
  | { capability: LlmCapability; choice: LlmModelChoice };

/** The provider's product name, which stays in English. */
export function choiceProviderLabel(provider: ModelChoice["provider"]): string {
  return isMachineTranslationProvider(provider)
    ? machineTranslationProviderLabels[provider]
    : llmProviderContentEditoralog[provider].label;
}

export function choiceKey(m: ModelChoice) {
  return [m.source, m.provider, m.id].join(":");
}
export function gatewayId(m: LlmModelChoice) {
  return toVercelAiGatewayModelId({ provider: m.provider, model: m.id });
}
