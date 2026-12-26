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
  glossaryFailureFeedback,
  glossaryTermsForTargetLocale,
  sourceContainsTerm,
  validateGlossaryTermsInTranslation,
  type GlossaryValidationFailure,
} from "@/lib/glossary/validate-glossary-terms-in-translation";
import type { SandboxTranslationContext } from "@/lib/translation/domain";

type ImageGlossaryTerm = NonNullable<SandboxTranslationContext["glossaryTerms"]>[number];

/** Joins text read off an image (text layers or extraction) in reading order. */
export function imageTextFromRegions(regions: ReadonlyArray<{ text: string }>): string {
  return regions
    .map((region) => region.text.trim())
    .filter(Boolean)
    .join("\n");
}

function glossaryTermsForLocale(
  context: SandboxTranslationContext | null | undefined,
  targetLocale: string,
): ImageGlossaryTerm[] {
  return glossaryTermsForTargetLocale(context?.glossaryTerms ?? [], targetLocale);
}

/**
 * The glossary terms that apply to this image and locale and that QA can check: the
 * source text contains them and they are marked preferred or forbidden.
 */
export function checkableImageGlossaryTerms(input: {
  context: SandboxTranslationContext | null | undefined;
  targetLocale: string;
  sourceText: string;
}): ImageGlossaryTerm[] {
  return glossaryTermsForLocale(input.context, input.targetLocale).filter(
    (term) =>
      term.forbidden != null &&
      sourceContainsTerm(input.sourceText, {
        sourceTerm: term.sourceTerm,
        caseSensitive: term.caseSensitive === true,
        exactFormOnly: term.exactFormOnly,
        overriddenBy: term.overriddenBy,
      }),
  );
}

/**
 * Prompt lines that give an image job the same project context a text job gets:
 * project translation context, job context, workspace guidelines, job instructions and
 * glossary terms for the target locale. Context is guidance; glossary rules apply to
 * the text rendered in the image.
 */
export function buildImageTranslationContextLines(input: {
  context: SandboxTranslationContext | null | undefined;
  targetLocale: string;
  instructions?: string | null;
  retryFeedback?: string | null;
}): string[] {
  const { context } = input;
  const lines: string[] = [];
  const projectContext = context?.projectTranslationContext?.trim();
  const jobContext = context?.jobContext?.trim();
  const knowledgeMemory = context?.knowledgeMemory?.trim();
  const instructions = input.instructions?.trim();
  const glossaryTerms = glossaryTermsForLocale(context, input.targetLocale);

  if (projectContext || jobContext || knowledgeMemory || glossaryTerms.length > 0) {
    lines.push(
      "Project context, workspace guidelines, and glossary rules below are guidance for the text rendered in the image. Never render them as text in the image.",
    );
  }
  if (context?.projectName?.trim()) {
    lines.push(`Project: ${context.projectName.trim()}`);
  }
  if (projectContext) {
    lines.push(`Project translation context: ${projectContext}`);
  }
  if (jobContext) {
    lines.push(`Job context: ${jobContext}`);
  }
  if (knowledgeMemory) {
    lines.push(`Workspace guidelines (style guide): ${knowledgeMemory}`);
  }
  if (instructions) {
    lines.push(`Project instructions: ${instructions}`);
  }
  if (glossaryTerms.length > 0) {
    lines.push(
      "Glossary terms: when the source text contains a source term, render the target term exactly. Never render a forbidden term.",
      ...glossaryTerms.map((term) =>
        [
          `- ${term.sourceTerm} -> ${term.targetTerm} (${term.targetLocale})`,
          term.forbidden ? "forbidden" : null,
          term.description ? `note: ${term.description}` : null,
        ]
          .filter(Boolean)
          .join("; "),
      ),
    );
  }
  if (input.retryFeedback?.trim()) {
    lines.push(
      `The previous localized image broke glossary rules. Fix them:\n${input.retryFeedback.trim()}`,
    );
  }
  return lines;
}

/** Glossary and forbidden-term QA on text read off the source and localized images. */
export function validateImageGlossary(input: {
  context: SandboxTranslationContext | null | undefined;
  targetLocale: string;
  sourceText: string;
  targetText: string;
}): GlossaryValidationFailure[] {
  return validateGlossaryTermsInTranslation({
    sourceText: input.sourceText,
    translatedText: input.targetText,
    terms: checkableImageGlossaryTerms(input).map((term) => ({
      ...term,
      forbidden: term.forbidden ?? null,
    })),
  });
}

export function imageGlossaryRetryFeedback(failures: GlossaryValidationFailure[]): string {
  return [...new Set(failures.map(glossaryFailureFeedback))].join("\n");
}
