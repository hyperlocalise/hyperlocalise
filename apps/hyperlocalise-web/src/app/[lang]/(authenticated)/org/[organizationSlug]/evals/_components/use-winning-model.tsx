"use client";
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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import {
  useModelSettings,
  useSaveModelPreference,
} from "@/components/model-picker/use-model-settings";
import { choiceProviderLabel } from "@/lib/providers/shared/model-preferences";
import { isWinningModel, type NamedEvalRun } from "@/packages/ai/comparing-versions/eval";
import type { WinningModel } from "@/packages/ai/comparing-versions/use-winning-model";

import { fileTranslationChoice, modelInUse } from "./eval-models";

/** Sets the model that won as the one of its language, as "Models by language" in AI Engine does. */
export function useWinningModel(
  organizationSlug: string,
  evalRun: NamedEvalRun | undefined,
): WinningModel | undefined {
  const won = Boolean(evalRun && isWinningModel(evalRun));
  const settings = useModelSettings(organizationSlug, won).data;
  const save = useSaveModelPreference(organizationSlug);
  if (!won || !evalRun || !settings?.canManage) return undefined;

  const locale = evalRun.testSet.targetLocale;
  const { model } = evalRun.candidate;
  const found = fileTranslationChoice(model, settings);
  if (!found) return undefined;
  const { choice, provider } = found;
  return {
    status:
      modelInUse(settings.preferences, locale) === model ? "inUse" : choice ? "ready" : "needsKey",
    company: choiceProviderLabel(provider),
    onUse: async () => {
      if (choice) await save({ capability: "translationByLocale", locale, choice });
    },
    settingsLink: <OrgNavLink href={`/org/${organizationSlug}/ai-engine`} />,
  };
}
