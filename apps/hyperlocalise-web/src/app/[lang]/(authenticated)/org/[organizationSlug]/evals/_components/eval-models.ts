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
import type { IntlShape } from "react-intl";

import type { ModelSettings } from "@/components/model-picker/use-model-settings";
import { formatModelName } from "@/lib/models/format-model-name";
import { llmProviderContentEditoralog } from "@/lib/providers/shared/catalog";
import {
  choiceProviderLabel,
  defaultChoice,
  gatewayId,
  machineTranslationChoiceFor,
  machineTranslationModelId,
  isMachineTranslationChoice,
  managedModels,
  ownKeyMachineTranslationChoice,
  translationModelFor,
  type LlmModelChoice,
  type MachineTranslationChoice,
  type ModelChoice,
  type ModelPreferences,
} from "@/lib/providers/shared/model-preferences";
import type { LlmProvider } from "@/lib/database/types";
import type { ModelGroup, ModelOption } from "@/packages/ai/choosing-models/model-picker";

import { evalModelsMessages as messages } from "./eval-models.messages";

type ConnectedSettings = Pick<ModelSettings, "connections">;
type EngineSettings = Pick<ModelSettings, "machineTranslationEngines" | "engineConnections">;

const PROVIDERS = Object.keys(llmProviderContentEditoralog) as LlmProvider[];
const MANAGED: LlmModelChoice[] = managedModels.map((model) => ({ ...model, source: "managed" }));
const isManaged = (provider: LlmProvider, id: string) =>
  managedModels.some((model) => model.provider === provider && model.id === id);
const OWN_KEY: LlmModelChoice[] = PROVIDERS.flatMap((provider) =>
  llmProviderContentEditoralog[provider].models
    .filter((id) => !isManaged(provider, id))
    .map((id) => ({ source: "byok", provider, id })),
);

const toOption = (choice: LlmModelChoice): ModelOption => ({
  key: gatewayId(choice),
  name: formatModelName(choice.id),
  provider: choice.provider,
  // An eval itself runs every model on our account.
  source: "managed",
});

const hasKey = ({ connections }: ConnectedSettings, provider: LlmProvider) =>
  connections.some((connection) => connection.provider === provider);

/**
 * The models an eval can compare. First those that file translation includes, then the others by
 * company, which it only runs on the workspace's own key. All of them run through the AI Gateway.
 */
export function evalModelGroups(
  { formatMessage: t }: Pick<IntlShape, "formatMessage">,
  settings: ConnectedSettings | undefined,
): ModelGroup[] {
  return [
    { key: "managed", label: t(messages.included), models: MANAGED.map(toOption) },
    ...PROVIDERS.map((provider) => {
      const company = choiceProviderLabel(provider);
      return {
        key: provider,
        label: company,
        models: OWN_KEY.filter((choice) => choice.provider === provider).map(toOption),
        note:
          settings && !hasKey(settings, provider)
            ? t(messages.needsKey, { company })
            : t(messages.usesKey, { company }),
      };
    }),
  ];
}

/** The translation engines that the workspace can use: Lara, and those it has a key for. */
function engineChoices(settings: EngineSettings): MachineTranslationChoice[] {
  return [
    ...settings.machineTranslationEngines.map((engine) => ({
      ...engine,
      source: "managed" as const,
    })),
    ...settings.engineConnections.map(({ provider }) => ownKeyMachineTranslationChoice(provider)),
  ];
}

/** The engines an eval can compare. A key of the workspace's own pays for DeepL and Google Translate. */
export function evalEngineGroups(
  { formatMessage: t }: Pick<IntlShape, "formatMessage">,
  settings: EngineSettings | undefined,
): ModelGroup[] {
  const choices = settings ? engineChoices(settings) : [];
  if (choices.length === 0) return [];
  return [
    {
      key: "engines",
      label: t(messages.engines),
      models: choices.map((choice) => ({
        key: machineTranslationModelId(choice),
        name: formatModelName(choice.id),
        provider: choice.provider,
        source: choice.source,
      })),
      note: t(messages.enginesNote),
    },
  ];
}

/**
 * What to save so that file translation uses a model of an eval. `choice` is null when that needs a
 * key the workspace doesn't have. Undefined for a model that people can't choose for files.
 */
export function fileTranslationChoice(
  key: string,
  settings: ConnectedSettings & EngineSettings,
): { choice: ModelChoice | null; provider: ModelChoice["provider"] } | undefined {
  const engine = machineTranslationChoiceFor(key);
  if (engine) {
    const isReady = engineChoices(settings).some((choice) => choice.id === engine.id);
    // Lara takes no key, so without it there is nothing for people to do.
    if (!isReady && engine.source === "managed") return undefined;
    return { choice: isReady ? engine : null, provider: engine.provider };
  }
  const choice = [...MANAGED, ...OWN_KEY].find((model) => gatewayId(model) === key);
  if (!choice) return undefined;
  const isReady = choice.source === "managed" || hasKey(settings, choice.provider);
  return { choice: isReady ? choice : null, provider: choice.provider };
}

/** The key of the model or engine that a workspace translates a language with. */
export function modelInUse(
  preferences: Pick<ModelPreferences, "translation" | "translationByLocale">,
  locale: string,
): string {
  const choice = translationModelFor(preferences, locale);
  return isMachineTranslationChoice(choice) ? machineTranslationModelId(choice) : gatewayId(choice);
}

/** Today's default against the next model of our own list. */
export const EVAL_START_MODELS = {
  baseline: gatewayId(defaultChoice),
  candidate: gatewayId({ ...managedModels[1], source: "managed" }),
};
