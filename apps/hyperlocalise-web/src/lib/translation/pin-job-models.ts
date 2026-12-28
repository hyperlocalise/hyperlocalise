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
import { modelSettings } from "@/lib/providers/model-preferences";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import { err, ok, type Result } from "@/lib/primitives/result/results";

import {
  groupLocalesByPreference,
  translationModelGroupsMetadata,
  translationModelGroupsSource,
} from "./translation-model-choice";

/**
 * The models a new job runs on, as its metadata, and who pays for them. Keys are resolved only when
 * the job runs. A model chosen for the job is for all its languages. Otherwise each language has
 * its own.
 */
export async function pinJobModels({
  organizationId,
  model,
  targetLocales,
}: {
  organizationId: string;
  model?: ModelChoice;
  targetLocales: string[];
}): Promise<
  Result<
    { metadata: Record<string, string>; source: ModelChoice["source"] | undefined },
    { code: "translation_model_key_missing"; message: string }
  >
> {
  const { connections, engineConnections, preferences } = await modelSettings(organizationId);
  const models = model
    ? [{ model, locales: targetLocales }]
    : groupLocalesByPreference(preferences, targetLocales);
  const keyMissing = models.some(
    (group) =>
      group.model.source === "byok" &&
      ![...connections, ...engineConnections].some((key) => key.provider === group.model.provider),
  );
  if (keyMissing) {
    return err({
      code: "translation_model_key_missing",
      message: "Connect the provider before creating the job.",
    });
  }
  return ok({
    metadata: translationModelGroupsMetadata(models, preferences.translation),
    source: translationModelGroupsSource(models),
  });
}
