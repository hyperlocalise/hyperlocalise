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
import { formatModelName } from "@/lib/models/format-model-name";
import { llmProviderContentEditoralog } from "@/lib/providers/shared/catalog";
import {
  choiceProviderLabel,
  defaultChoice,
  gatewayId,
  managedModels,
} from "@/lib/providers/shared/model-preferences";
import type { LlmProvider } from "@/lib/database/types";
import type { ModelGroup } from "@/packages/ai/choosing-models/model-picker";

/** The models an eval can compare, by company. All of them run through the AI Gateway. */
export const EVAL_MODELS: ModelGroup[] = (
  Object.keys(llmProviderContentEditoralog) as LlmProvider[]
).map((provider) => {
  const ids = new Set<string>([
    ...managedModels.filter((model) => model.provider === provider).map(({ id }) => id),
    ...llmProviderContentEditoralog[provider].models,
  ]);
  return {
    key: provider,
    label: choiceProviderLabel(provider),
    models: [...ids].map((id) => ({
      key: gatewayId({ source: "managed", provider, id } as typeof defaultChoice),
      name: formatModelName(id),
      provider,
      source: "managed",
    })),
  };
});

/** Today's default against the next model of our own list. */
export const EVAL_START_MODELS = {
  baseline: gatewayId(defaultChoice),
  candidate: gatewayId({ ...managedModels[1], source: "managed" }),
};
