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
import type { Page } from "playwright";

import { modelPickerMessages } from "@/packages/ai/choosing-models/model-picker.messages";
import { languageModelsMessages } from "@/packages/ai/setting-default-models/language-models.messages";
import { formatModelName } from "@/lib/models/format-model-name";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import { toVercelAiGatewayModelId } from "@/lib/providers/shared/vercel-ai-gateway-model-id";

import { aiRequestsWithText, MANAGED_MODEL } from "./ai-provider-fixture";
import { languageNameText, languageOptionText, uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

/** A model on the managed gateway that is not the default. */
export const CLAUDE_MODEL = {
  source: "managed",
  provider: "anthropic",
  id: "claude-sonnet-4-6",
} satisfies ModelChoice;

/** What the AI mock records for the default model. The stack's web app leaves out "openai/". */
export const DEFAULT_AT_GATEWAY = MANAGED_MODEL.id;
export const CLAUDE_AT_GATEWAY = toVercelAiGatewayModelId({
  provider: CLAUDE_MODEL.provider,
  model: CLAUDE_MODEL.id,
});

/** The models that the AI mock was asked to translate a text into a language with. */
export async function modelsAsked(sourceText: string, locale: string) {
  const requests = await aiRequestsWithText(sourceText, locale);
  return [...new Set(requests.map(({ model }) => model?.replace(/^openai\//, "")))];
}

/** The table "Models by language" on the open AI engine page. */
const languageModels = (page: Page) =>
  page.getByRole("table", { name: uiText(languageModelsMessages.title), exact: true });

/** A language's picker on the open AI engine page, when it shows this model. */
export function languageModelPicker(page: Page, locale: string, choice: ModelChoice) {
  const label = uiText(languageModelsMessages.model, { language: languageNameText(locale) });
  const source = uiText(
    choice.source === "byok" ? modelPickerMessages.yourKey : modelPickerMessages.managed,
  );
  return languageModels(page).getByRole("combobox", {
    name: [label, formatModelName(choice.id), source].join(", "),
    exact: true,
  });
}

/** Gives a language a model of its own on the open AI engine page, and waits until it is saved. */
export async function giveLanguageModel(page: Page, locale: string, choice: ModelChoice) {
  await page
    .getByRole("button", { name: uiText(languageModelsMessages.add), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  await page.getByPlaceholder(uiText(languageModelsMessages.search), { exact: true }).fill(locale);
  await page.getByRole("option", { name: languageOptionText(locale), exact: true }).click();
  // The language is saved with the model it had, and then its picker opens.
  await page
    .getByRole("option", { name: formatModelName(choice.id), exact: true })
    .first()
    .click({ timeout: UI_TIMEOUT_MS });
  await languageModelPicker(page, locale, choice).waitFor({
    state: "visible",
    timeout: UI_TIMEOUT_MS,
  });
}

/** Sends a language back to the model of translations on the open AI engine page. */
export async function removeLanguageModel(page: Page, locale: string) {
  const remove = languageModels(page).getByRole("button", {
    name: uiText(languageModelsMessages.remove, { language: languageNameText(locale) }),
    exact: true,
  });
  await remove.click({ timeout: UI_TIMEOUT_MS });
  await remove.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}
