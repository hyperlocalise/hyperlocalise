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
import type { AiAction } from "@/lib/billing/past-action-cost";
import { storedPreferences } from "@/lib/providers/model-preferences";
import { organizationHasOwnModelKey } from "@/lib/providers/organization-language-model";
import {
  choiceProviderLabel,
  isMachineTranslationProvider,
  languageModelFor,
} from "@/lib/providers/shared/model-preferences";

export type AiActionPayer =
  /** `provider` is null when it depends on which key was saved last. */
  | { kind: "own_key"; provider: string | null }
  | { kind: "credit" }
  /** It runs on a model that the past charges are not from. */
  | { kind: "credit_without_past" }
  /** It uses credit, but starts without any left. */
  | { kind: "credit_unchecked" };

/** Who pays for the next one of an action, by the same choices as the action itself. */
export async function readAiActionPayer({
  organizationId,
  action,
  locale,
}: {
  organizationId: string;
  action: AiAction;
  locale?: string;
}): Promise<AiActionPayer> {
  if (action === "context") {
    // The check goes by the model for questions, and the lookup runs on the one for code.
    const [checked, runs] = await Promise.all([
      organizationHasOwnModelKey(organizationId, "ask"),
      organizationHasOwnModelKey(organizationId, "coding"),
    ]);
    if (runs) return { kind: "own_key", provider: null };
    return { kind: checked ? "credit_unchecked" : "credit" };
  }
  if (action !== "suggestion" && action !== "passage") return { kind: "credit" };

  const preferences = await storedPreferences(organizationId);
  if (!preferences) {
    const ownKey = await organizationHasOwnModelKey(organizationId, "translation");
    return ownKey ? { kind: "own_key", provider: null } : { kind: "credit" };
  }
  const model =
    (locale ? languageModelFor(preferences.translationByLocale, locale) : null) ??
    preferences.translation;
  const isMachineTranslation = isMachineTranslationProvider(model.provider);
  // A passage comes with instructions, which only a language model follows, so it runs on ours.
  if (isMachineTranslation && action === "passage") return { kind: "credit" };
  if (model.source === "byok") {
    return { kind: "own_key", provider: choiceProviderLabel(model.provider) };
  }
  return { kind: isMachineTranslation ? "credit_without_past" : "credit" };
}
