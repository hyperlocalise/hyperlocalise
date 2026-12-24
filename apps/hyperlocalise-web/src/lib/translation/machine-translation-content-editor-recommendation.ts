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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { FailureCause } from "@/lib/job-events/failure-cause";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { effectivePlaceholderPatternsSql } from "@/lib/projects/files/effective-placeholder-patterns";
import {
  choiceProviderLabel,
  type MachineTranslationChoice,
} from "@/lib/providers/shared/model-preferences";
import type {
  ContentEditorAiRecommendationError,
  ContentEditorAiRecommendationInput,
  ContentEditorAiRecommendationResult,
  StringTranslationGenerator,
  TranslationFileSettings,
} from "@/lib/translation/domain";
import { billLaraUsage } from "@/lib/translation/lara-string-translation";
import { reportingEveryEngineFailure } from "@/lib/translation/machine-translation-string-engine";

const TRY_AGAIN = "Try again in a few minutes.";

/** What the editor shows when an engine gave no usable suggestion. */
function failureMessage(engine: string, cause: FailureCause | undefined): string {
  switch (cause) {
    case "model_language_unsupported":
      return `${engine} doesn't support this language. To get suggestions in it, choose another translation model in AI engine.`;
    case "answer_rejected":
      return `${engine}'s translation repeated the source text or was too long for this string. Translate it yourself.`;
    case "validation_failed":
      return `${engine}'s translation broke a placeholder or the formatting. Translate this string yourself.`;
    case "model_rate_limited":
      return `${engine} is too busy to answer. ${TRY_AGAIN}`;
    case "model_timeout":
      return `${engine} took too long to answer. ${TRY_AGAIN}`;
    case "model_unavailable":
      return `${engine} is unavailable. ${TRY_AGAIN}`;
    case "provider_key_rejected":
      return `${engine} refused this workspace's API key. Check or replace the key in AI engine.`;
    case "provider_quota_exhausted":
      return `This workspace's ${engine} account reached its limit. Check its plan, or choose another translation model in AI engine.`;
    default:
      return `${engine} couldn't translate this string. ${TRY_AGAIN}`;
  }
}

/**
 * Suggests a machine translation of a string, from the engine its jobs run on, so a suggestion
 * reads like the translations around it. An engine takes no glossary, guidelines or draft and gives
 * no reason, and an answer that breaks the string's limit or placeholders is refused.
 */
export async function recommendWithMachineTranslation(
  input: ContentEditorAiRecommendationInput,
  machineTranslation: {
    choice: MachineTranslationChoice;
    project: { name: string; translationContext: string };
    translateStringJob: StringTranslationGenerator;
  },
): Promise<Result<ContentEditorAiRecommendationResult, ContentEditorAiRecommendationError>> {
  const result = await reportingEveryEngineFailure(
    machineTranslation.translateStringJob({
      projectName: machineTranslation.project.name,
      projectTranslationContext: machineTranslation.project.translationContext,
      jobInput: {
        sourceText: input.sourceText,
        sourceLocale: input.sourceLocale,
        targetLocales: [input.targetLocale],
        maxLength: input.maxLength,
      },
      fileSettings: await loadFileSettings(input.projectId, input.sourcePath),
    }),
  );

  const [translation] = result.translations;
  if (!translation) {
    const cause = result.failures?.[0]?.cause;
    return err({
      code: "ai_recommendation_failed",
      message: failureMessage(choiceProviderLabel(machineTranslation.choice.provider), cause),
    });
  }

  await billLaraUsage(db, {
    organizationId: input.organizationId,
    // Reports find editor suggestions by this prefix (`reporting-ai-attribution.go`).
    workKey: `editor-suggestion:${randomUUID()}`,
    characters: result.laraCharacters,
    projectId: input.projectId,
    actorUserId: input.actorUserId,
  });
  return ok({ aiSuggestion: translation.text });
}

/**
 * How the string's file writes messages and placeholders. The editor sends a path, not a branch,
 * and branches rarely differ in these. Undefined for a file we don't store, as in a connected TMS.
 */
async function loadFileSettings(
  projectId: string,
  sourcePath: string,
): Promise<TranslationFileSettings | undefined> {
  const files = schema.repositorySourceFiles;
  const [file] = await db
    .select({
      sourcePath: files.sourcePath,
      messageFormat: files.messageFormat,
      placeholderPatterns: effectivePlaceholderPatternsSql(
        files.placeholderPatterns,
        files.projectId,
      ),
    })
    .from(files)
    .where(and(eq(files.projectId, projectId), eq(files.sourcePath, sourcePath)))
    .limit(1);
  return file;
}
