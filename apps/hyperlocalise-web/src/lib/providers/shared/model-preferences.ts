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

/** The engine behind such a name, or undefined for any other model. */
export function machineTranslationChoiceFor(modelId: string): MachineTranslationChoice | undefined {
  return [
    ...managedMachineTranslationEngines.map((engine) => ({
      ...engine,
      source: "managed" as const,
    })),
    ...ownKeyMachineTranslationEngines.map(({ provider }) =>
      ownKeyMachineTranslationChoice(provider),
    ),
  ].find((choice) => machineTranslationModelId(choice) === modelId);
}

export const defaultChoice: LlmModelChoice = { ...managedModels[0], source: "managed" };
/** Models for single languages, by the language they were saved for. */
export type LanguageModels = Record<string, ModelChoice>;
export type ModelPreferences = {
  translation: ModelChoice;
  /** Languages that translate on a model of their own, instead of `translation`. */
  translationByLocale: LanguageModels;
} & Record<LlmCapability, LlmModelChoice>;
/** Most languages a workspace can give a model of their own. */
export const MAX_LANGUAGE_MODELS = 200;
export function initialPreferences(model: LlmModelChoice = defaultChoice): ModelPreferences {
  return {
    translation: model,
    translationByLocale: {},
    ask: model,
    coding: model,
    proofreading: defaultChoice,
  };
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

/** The stored models of single languages, without the ones that no longer validate. */
function readLanguageModels(stored: unknown): LanguageModels {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored).flatMap(([locale, model]) => {
      const choice = modelChoiceSchema.safeParse(model);
      if (choice.success) return [[locale, choice.data] as const];
      // An own-key choice keeps its key, as the other preferences do.
      const isOwnKey = (model as { source?: unknown } | null)?.source === "byok";
      return isOwnKey ? [[locale, validChoiceOr(model)] as const] : [];
    }),
  );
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
    translationByLocale: readLanguageModels(record.translationByLocale),
    ask: validChoiceOr(record.ask),
    coding: validChoiceOr(record.coding),
    proofreading: validChoiceOr(record.proofreading),
  };
}

function localeKey(locale: string): string {
  return locale.trim().replaceAll("_", "-").toLowerCase();
}

/** Whether two spellings name one language, such as `pt_br` and `pt-BR`. */
export function isSameLocale(left: string, right: string): boolean {
  return localeKey(left) === localeKey(right);
}

/**
 * The model saved for a language, or null when it has none. A language without its own model uses
 * that of its base language, so `fr` covers `fr-CA`, and `zh-Hant` covers `zh-Hant-TW`.
 */
export function languageModelFor(models: LanguageModels, locale: string): ModelChoice | null {
  const byKey = new Map(Object.entries(models).map(([key, model]) => [localeKey(key), model]));
  const subtags = localeKey(locale).split("-");
  for (let length = subtags.length; length > 0; length--) {
    const model = byKey.get(subtags.slice(0, length).join("-"));
    if (model) return model;
  }
  return null;
}

/** The model a language translates on: its own, or the workspace's translation model. */
export function translationModelFor(
  preferences: Pick<ModelPreferences, "translation" | "translationByLocale">,
  locale: string,
): ModelChoice {
  return languageModelFor(preferences.translationByLocale, locale) ?? preferences.translation;
}

/** Every model the workspace has chosen, for each capability and each language. */
export function chosenModels(preferences: ModelPreferences): ModelChoice[] {
  const { translationByLocale, ...models } = preferences;
  return [...Object.values(models), ...Object.values(translationByLocale)];
}

/**
 * A change to one capability's preference, or to the model of one language, where null goes back to
 * the translation model. Only translation takes a machine translation engine.
 */
export type ModelPreferenceUpdate =
  | { capability: "translation"; choice: ModelChoice }
  | { capability: "translationByLocale"; locale: string; choice: ModelChoice | null }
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
