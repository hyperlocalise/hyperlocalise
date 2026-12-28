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
import { db, schema } from "@/lib/database/client";
import { glossaryTermsForTargetLocale } from "@/lib/glossary/validate-glossary-terms-in-translation";
import type { TranslationContext } from "@/lib/translation/domain";
import type { GenerationModel, GuidelinesUsed } from "@/lib/translation/generation-provenance";
import { safeErrorMessage } from "@/lib/safe-error-log-fields";
import { sql } from "drizzle-orm";

/** The longest project context or string note kept: the panel shows its start. */
const CONTEXT_TEXT_LIMIT = 600;

/**
 * What is kept of one string in one language (`translation_job_key_inputs.input`): what the model
 * was given, or the score of the memory match that filled it.
 */
export type StoredTranslationJobKeyInput = TranslationJobKeyInput | { memoryMatchScore: number };

/**
 * What the model was given for one string in one language (`translation_job_key_inputs.input`).
 * go-svc reads it (`apps/go-svc/editor-cat-how-translated.go`), so change both together. Guideline text is
 * never kept, only which documents were used.
 */
export type TranslationJobKeyInput = {
  /** The source text the model translated. */
  sourceText: string;
  model: GenerationModel;
  /** A machine translation engine is sent the text alone. */
  engine: "llm" | "machine_translation";
  glossaryTerms: Array<{
    sourceTerm: string;
    targetTerm: string;
    targetLocale: string;
    forbidden: boolean | null;
    caseSensitive: boolean;
  }>;
  /** Translation memory matches in the prompt, closest first. */
  matches: Array<{ source: string; target: string; score?: number; memoryName?: string }>;
  guidelines: GuidelinesUsed["documents"];
  projectContext: string;
  stringContext: string;
  screenshot: boolean;
  /** The first answer broke a rule, so the model was asked again. */
  retried: boolean;
};

const shortened = (text: string | null | undefined) =>
  Array.from((text ?? "").trim())
    .slice(0, CONTEXT_TEXT_LIMIT)
    .join("");

/** What the model saw for one language of a string: only that language's terms and matches. */
export function translationJobKeyInput(input: {
  sourceText: string;
  targetLocale: string;
  model: GenerationModel;
  engine: TranslationJobKeyInput["engine"];
  context: Pick<TranslationContext, "glossaryTerms" | "translationMemoryMatches">;
  guidelines: GuidelinesUsed;
  projectContext: string | null | undefined;
  /** The string's own note and what Find context saved for it. */
  stringContext: string | null | undefined;
  screenshot: boolean;
  retried: boolean;
}): TranslationJobKeyInput {
  const { sourceText, targetLocale, model, engine } = input;
  if (engine === "machine_translation") {
    return {
      sourceText,
      model,
      engine,
      glossaryTerms: [],
      matches: [],
      guidelines: [],
      projectContext: "",
      stringContext: "",
      screenshot: false,
      retried: false,
    };
  }
  return {
    sourceText,
    model,
    engine,
    glossaryTerms: glossaryTermsForTargetLocale(input.context.glossaryTerms, targetLocale).map(
      (term) => ({
        sourceTerm: term.sourceTerm,
        targetTerm: term.targetTerm,
        targetLocale: term.targetLocale,
        forbidden: term.forbidden,
        caseSensitive: term.caseSensitive === true,
      }),
    ),
    matches: input.context.translationMemoryMatches
      .filter((match) => match.targetLocale === targetLocale)
      .map((match) => ({
        source: match.sourceText,
        target: match.targetText,
        memoryName: match.memoryName,
        ...(match.matchScore === null ? {} : { score: Math.round(match.matchScore) }),
      })),
    guidelines: input.guidelines.documents.filter(
      ({ locale }) => !locale || locale === targetLocale,
    ),
    projectContext: shortened(input.projectContext),
    stringContext: shortened(input.stringContext),
    screenshot: input.screenshot,
    retried: input.retried,
  };
}

/**
 * Keeps what the model saw, or the score of the memory match, for the languages a key job saved.
 * The translations are already saved, so a failure here only means the editor says that it wasn't
 * kept.
 */
export async function recordTranslationJobKeyInputs(input: {
  jobId: string;
  translationKeyId: string;
  targetLocales: string[];
  inputFor: (targetLocale: string) => StoredTranslationJobKeyInput;
}) {
  if (input.targetLocales.length === 0) return;
  try {
    const table = schema.translationJobKeyInputs;
    await db
      .insert(table)
      .values(
        input.targetLocales.map((targetLocale) => ({
          jobId: input.jobId,
          translationKeyId: input.translationKeyId,
          targetLocale,
          input: input.inputFor(targetLocale),
        })),
      )
      .onConflictDoUpdate({
        target: [table.jobId, table.translationKeyId, table.targetLocale],
        set: { input: sql`excluded.input`, createdAt: sql`now()` },
      });
  } catch (error) {
    console.warn("[key-translation-job] how a string was translated could not be saved", {
      jobId: input.jobId,
      translationKeyId: input.translationKeyId,
      error: safeErrorMessage(error),
    });
  }
}
