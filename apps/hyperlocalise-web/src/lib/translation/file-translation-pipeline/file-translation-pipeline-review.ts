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
import type { FileTranslationSegmentStatus } from "@/lib/database/schema/file-translation-pipeline";
import {
  glossaryFailureFeedback,
  glossaryTermsForTargetLocale,
  validateGlossaryTermsInTranslation,
} from "@/lib/glossary/validate-glossary-terms-in-translation";
import {
  customPlaceholderFeedback,
  findJobCustomPlaceholderMismatch,
} from "@/lib/translation/custom-placeholder-protection";
import type { SandboxTranslationContext } from "@/lib/translation/domain";
import {
  fileTranslationAnswerOutcome,
  type FileTranslationAnswerOutcome,
} from "@/workflows/file-translation-answer-outcome";

import { capFeedback } from "./file-translation-pipeline-plan";
import type { PipelineAnswerRow } from "./file-translation-pipeline-store";

type GlossaryTerms = NonNullable<SandboxTranslationContext["glossaryTerms"]>;

/**
 * Checks one answer, model or reused, as the sandbox path checks each page: glossary terms for
 * its language and the file's custom placeholders.
 */
export function checkPipelineAnswer(input: {
  locale: string;
  sourceText: string;
  translatedText: string;
  glossaryRetried: boolean;
  approvedText?: string;
  glossaryTerms: GlossaryTerms;
  placeholderPatterns: readonly string[];
  strictTerminology: boolean;
}): { outcome: FileTranslationAnswerOutcome; glossaryFailed: boolean; feedback: string[] } {
  const failures = validateGlossaryTermsInTranslation({
    sourceText: input.sourceText,
    translatedText: input.translatedText,
    terms: glossaryTermsForTargetLocale(input.glossaryTerms, input.locale).map((term) => ({
      ...term,
      forbidden: term.forbidden ?? null,
    })),
  });
  const mismatch = findJobCustomPlaceholderMismatch({
    sourceText: input.sourceText,
    translatedText: input.translatedText,
    patterns: input.placeholderPatterns,
    approvedText: input.approvedText,
  });
  const outcome = fileTranslationAnswerOutcome({
    glossaryFailureCount: failures.length,
    placeholderMismatch: Boolean(mismatch),
    glossaryRetried: input.glossaryRetried,
    strictTerminology: input.strictTerminology,
  });
  const feedback =
    outcome === "retry"
      ? [
          ...failures.map(glossaryFailureFeedback),
          ...(mismatch ? [customPlaceholderFeedback(mismatch)] : []),
        ]
      : [];
  return { outcome, glossaryFailed: input.glossaryRetried || failures.length > 0, feedback };
}

const OUTCOME_STATUS: Record<
  Exclude<FileTranslationAnswerOutcome, "retry">,
  FileTranslationSegmentStatus
> = {
  accept: "accepted",
  review: "review",
  hold: "held",
};

/**
 * Decides each answer of a batch. An answer sent back is translated again in the next round with
 * the feedback; after the last round it fails, and its language goes to a follow-up job.
 */
export function reviewPipelineAnswers(input: {
  rows: readonly PipelineAnswerRow[];
  finalRound: boolean;
  glossaryTerms: GlossaryTerms;
  placeholderPatterns: readonly string[];
  strictTerminology: boolean;
}) {
  const feedback = new Map<string, string[]>();
  let retryCount = 0;
  const outcomes = input.rows.map((row) => {
    const checked = checkPipelineAnswer({
      locale: row.locale,
      sourceText: row.sourceText,
      translatedText: row.text,
      glossaryRetried: row.glossaryRetried,
      glossaryTerms: input.glossaryTerms,
      placeholderPatterns: input.placeholderPatterns,
      strictTerminology: input.strictTerminology,
    });
    if (checked.outcome === "retry") {
      retryCount += 1;
      const lines = feedback.get(row.locale) ?? [];
      lines.push(...checked.feedback);
      feedback.set(row.locale, lines);
      return {
        locale: row.locale,
        key: row.key,
        status: (input.finalRound ? "failed" : "pending") as FileTranslationSegmentStatus,
        glossaryRetried: checked.glossaryFailed,
      };
    }
    return {
      locale: row.locale,
      key: row.key,
      status: OUTCOME_STATUS[checked.outcome],
      glossaryRetried: checked.glossaryFailed,
      // Held strings are left for people: the output keeps their source text.
      ...(checked.outcome === "hold" ? { text: row.sourceText } : {}),
    };
  });
  return {
    outcomes,
    retryCount,
    feedbackByLocale: Object.fromEntries(
      [...feedback.entries()].map(([locale, lines]) => [locale, capFeedback(lines)]),
    ),
  };
}
