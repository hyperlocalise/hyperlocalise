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
import {
  isMachineTranslationChoice,
  modelChoiceSchema,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";
import {
  LANGUAGE_MODELS_METADATA_KEY,
  parseTranslationModelGroups,
  withModelSource,
} from "@/lib/translation/translation-model-choice";

import type { JobDetailRecord } from "./job-detail-types";

type JobWithInput = Pick<JobDetailRecord, "inputPayload">;

function jobMetadata(job: JobWithInput) {
  return (job.inputPayload as { metadata?: Record<string, unknown> } | null)?.metadata;
}

/** The models of a job whose languages use different ones, or an empty list for any other job. */
export function readJobLanguageModels(
  job: JobWithInput,
): Array<{ model: ModelChoice; locales: string[] }> {
  const metadata = jobMetadata(job);
  if (!metadata?.[LANGUAGE_MODELS_METADATA_KEY]) return [];
  const { targetLocales } = job.inputPayload as { targetLocales?: string[] };
  const groups = parseTranslationModelGroups(metadata, targetLocales ?? []);
  if (!groups.ok) return [];
  return groups.value.flatMap(({ model, locales }) =>
    model ? [{ model: withModelSource(model), locales }] : [],
  );
}

/**
 * The model or engine a job's page names: the one pinned when the job was made, or Lara when the
 * job ran on it without a pin, as the workspace default. Null when neither is known.
 */
export function readJobModel(
  job: Pick<JobDetailRecord, "inputPayload" | "generationModel">,
): ModelChoice | null {
  const metadata = jobMetadata(job);
  const pinned = modelChoiceSchema.safeParse({
    source: metadata?.modelSource,
    provider: metadata?.modelProvider,
    id: metadata?.modelId,
  });
  if (pinned.success) return pinned.data;

  const ran = modelChoiceSchema.safeParse({
    source: job.generationModel?.credentialSource === "gateway" ? "managed" : "byok",
    provider: job.generationModel?.provider,
    id: job.generationModel?.model,
  });
  return ran.success && isMachineTranslationChoice(ran.data) ? ran.data : null;
}
