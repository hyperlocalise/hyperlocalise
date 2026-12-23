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
import type {
  ContentEditorAiRecommendationError,
  ContentEditorAiRecommendationInput,
  ContentEditorAiRecommendationResult,
  StringTranslationGenerator,
  TranslationFileSettings,
} from "@/lib/translation/domain";
import {
  billLaraUsage,
  reportingEveryLaraFailure,
} from "@/lib/translation/lara-string-translation";

const TRY_AGAIN = "Try again in a few minutes.";

/** What the editor shows when Lara gave no usable suggestion. */
const FAILURE_MESSAGES: Partial<Record<FailureCause, string>> = {
  model_language_unsupported:
    "Lara doesn't support this language. To get suggestions in it, choose another translation model in AI engine.",
  answer_rejected:
    "Lara's translation repeated the source text or was too long for this string. Translate it yourself.",
  validation_failed:
    "Lara's translation broke a placeholder or the formatting. Translate this string yourself.",
  model_rate_limited: `Lara is too busy to answer. ${TRY_AGAIN}`,
  model_timeout: `Lara took too long to answer. ${TRY_AGAIN}`,
  model_unavailable: `Lara is unavailable. ${TRY_AGAIN}`,
};

/**
 * Suggests Lara's translation of a string: the engine its jobs run on, Lara Think included, so a
 * suggestion reads like the translations around it. Lara takes no glossary, guidelines or draft
 * and gives no reason, and an answer that breaks the string's limit or placeholders is refused.
 */
export async function recommendWithLara(
  input: ContentEditorAiRecommendationInput,
  lara: {
    project: { name: string; translationContext: string };
    translateStringJob: StringTranslationGenerator;
  },
): Promise<Result<ContentEditorAiRecommendationResult, ContentEditorAiRecommendationError>> {
  const result = await reportingEveryLaraFailure(
    lara.translateStringJob({
      projectName: lara.project.name,
      projectTranslationContext: lara.project.translationContext,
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
      message:
        (cause && FAILURE_MESSAGES[cause]) ?? `Lara couldn't translate this string. ${TRY_AGAIN}`,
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
