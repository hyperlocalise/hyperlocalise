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
/**
 * The checks a fresh machine translation of a chosen string passes before a key job saves it:
 * not an untranslated copy of the source, glossary terms kept, and the string file's format and
 * placeholders intact. Problems are phrased for the model, which gets one retry to fix them.
 */
import {
  glossaryTermsForTargetLocale,
  validateGlossaryTermsInTranslation,
  type GlossaryTermConstraint,
} from "@/lib/glossary/validate-glossary-terms-in-translation";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import type { ValidateSegmentBody } from "@/lib/go-svc/go-svc-client.types";
import type { MessageFormat } from "@/lib/i18n/message-format";
import { extractCustomPlaceholderSpans } from "@/lib/i18n/placeholder-patterns";
import type {
  TranslationRevisionQaCheck,
  TranslationRevisionQaFailure,
} from "@/lib/qa/revision-qa-check";
import {
  customPlaceholderFeedback,
  findCustomPlaceholderMismatch,
} from "@/lib/translation/custom-placeholder-protection";

const FORMAT_CHECK_TIMEOUT_MS = 10_000;

/** Placeholders left out when counting a source's words: {name}, {{name}}, %s, %1$d and tags. */
const PLACEHOLDER_PATTERN =
  /\{\{[^{}]*\}\}|\{[^{}]*\}|%(?:\d+\$)?[-+ #0]*\d*(?:\.\d+)?[a-zA-Z@]|<[^<>]+>/g;

function baseLanguage(locale: string) {
  return locale.split(/[-_]/)[0]!.toLowerCase();
}

/**
 * Whether a translation just repeats its source, as the model does when it can't translate a
 * string. Like the file job's rule (#1843) it needs two or more words, as one-word copies such as
 * brand names are often meant; words are counted outside placeholders, so `{first} {last}` can be
 * copied, and a target in the source's language (en-US to en-GB) may match it word for word.
 * The file's custom placeholders (`⟦AMOUNT1⟧ ⟦DATE1⟧`) are not words either.
 */
export function isUntranslatedCopy(input: {
  sourceText: string;
  translatedText: string;
  sourceLocale: string;
  targetLocale: string;
  placeholderPatterns?: readonly string[] | null;
}) {
  const source = input.sourceText.trim();
  if (!source || source !== input.translatedText.trim()) return false;
  if (baseLanguage(input.sourceLocale) === baseLanguage(input.targetLocale)) return false;
  const words = withoutCustomPlaceholders(source, input.placeholderPatterns)
    .replace(PLACEHOLDER_PATTERN, " ")
    .split(/\s+/)
    .filter((word) => /\p{L}/u.test(word));
  return words.length >= 2;
}

function withoutCustomPlaceholders(
  text: string,
  patterns: readonly string[] | null | undefined,
): string {
  let out = text;
  for (const span of extractCustomPlaceholderSpans(text, patterns).toReversed()) {
    out = `${out.slice(0, span.start)} ${out.slice(span.end)}`;
  }
  return out;
}

export type ValidateSegment = (body: ValidateSegmentBody) => Promise<{ checks: unknown[] }>;

/**
 * go-svc's format and placeholder checks alone (no optional modes). Not `validateScanSegment`,
 * whose in-app placeholder check reads one-word ICU options such as `other {Settings}` as
 * placeholders and would reject correct translations.
 */
const validateWithGoSvc: ValidateSegment = (body) =>
  createGoSvcServerClient().qaReport.validateSegment(body, {
    signal: AbortSignal.timeout(FORMAT_CHECK_TIMEOUT_MS),
  });

function failedCheckMessage(check: unknown) {
  if (typeof check !== "object" || check === null) return null;
  const { status, message } = check as { status?: unknown; message?: unknown };
  if (status !== "fail" || typeof message !== "string") return null;
  // go-svc appends the source and candidate text after " | "; the model already has both.
  return message.split(" | ")[0]!.trim();
}

export type TranslationFileSettings = {
  sourcePath?: string | null;
  messageFormat?: MessageFormat | null;
  placeholderPatterns?: readonly string[] | null;
};

/** Glossary rules the translation breaks, phrased as instructions for a retry. */
export function glossaryProblems(input: {
  sourceText: string;
  translatedText: string;
  terms: readonly GlossaryTermConstraint[];
}): string[] {
  return validateGlossaryTermsInTranslation({ ...input, terms: [...input.terms] }).map((failure) =>
    failure.forbidden
      ? `Do not use "${failure.targetTerm}" for "${failure.sourceTerm}".`
      : `Use "${failure.targetTerm}" for "${failure.sourceTerm}".`,
  );
}

/**
 * Format and placeholder errors from go-svc, with the string's own file settings. When go-svc
 * can't be reached the check is skipped: the translation is saved for review anyway, so an
 * outage doesn't fail every string.
 */
export async function formatProblems(
  input: TranslationFileSettings & {
    sourceText: string;
    translatedText: string;
    targetLocale: string;
  },
  validate: ValidateSegment = validateWithGoSvc,
): Promise<string[]> {
  return (await formatCheck(input, validate)).problems;
}

function failedCheckRecord(check: unknown): TranslationRevisionQaFailure | null {
  if (typeof check !== "object" || check === null) return null;
  const { id, status, category } = check as { id?: unknown; status?: unknown; category?: unknown };
  if (typeof id !== "string" || (status !== "fail" && status !== "warn")) return null;
  return { id, status, ...(typeof category === "string" && category ? { category } : {}) };
}

type FormatCheckResult = {
  problems: string[];
  /** Checks that failed or warned, for the revision's QA record. */
  failed: TranslationRevisionQaFailure[];
  /** go-svc could not be reached, so nothing was checked. */
  unavailable: boolean;
};

async function formatCheck(
  input: TranslationFileSettings & {
    sourceText: string;
    translatedText: string;
    targetLocale: string;
  },
  validate: ValidateSegment,
): Promise<FormatCheckResult> {
  try {
    const { checks } = await validate({
      sourceText: input.sourceText,
      targetText: input.translatedText,
      sourcePath: input.sourcePath ?? "",
      targetLocale: input.targetLocale,
      ...(input.messageFormat ? { messageFormat: input.messageFormat } : {}),
      ...(input.placeholderPatterns?.length
        ? { placeholderPatterns: [...input.placeholderPatterns] }
        : {}),
      modes: [],
      acceptedWords: [],
    });
    return {
      problems: checks.flatMap((check) => failedCheckMessage(check) ?? []),
      failed: checks.flatMap((check) => failedCheckRecord(check) ?? []),
      unavailable: false,
    };
  } catch (error) {
    console.warn("[accept-translations] go-svc format check failed; skipping it", {
      error: error instanceof Error ? error.message : "unknown error",
    });
    // Custom placeholders need no go-svc, so they are still checked: a job must not save an
    // answer that drops one just because the format check was down.
    const mismatch = findCustomPlaceholderMismatch(
      input.sourceText,
      input.translatedText,
      input.placeholderPatterns,
    );
    return mismatch
      ? {
          problems: [customPlaceholderFeedback(mismatch)],
          failed: [{ id: "custom-placeholder-mismatch", status: "fail", category: "placeholder" }],
          unavailable: true,
        }
      : { problems: [], failed: [], unavailable: true };
  }
}

/** Check id for glossary terms, as the editor reports it. */
const GLOSSARY_CHECK_ID = "glossary-compliance";

/**
 * The revision's QA record for an accepted job translation. Null when go-svc could not be
 * reached, so the history shows the version as not checked rather than passed.
 */
export function jobRevisionQaCheck(check: TranslationCheck): TranslationRevisionQaCheck | null {
  if (check.formatUnavailable) return null;
  return {
    version: 1,
    checkedBy: "job",
    trigger: "translation_job",
    modes: [],
    failed: check.failed,
    overridden: false,
  };
}

type TranslationCheckRecord = {
  /** Format, placeholder and glossary checks that failed or warned. */
  failed: TranslationRevisionQaFailure[];
  formatUnavailable: boolean;
};

export type TranslationCheck = TranslationCheckRecord &
  (
    | { ok: true }
    | {
        ok: false;
        problems: string[];
        /** Whether the answer just repeats the source. */
        copy: boolean;
        /**
         * False when only glossary terms are off. Such an answer is saved for review after the
         * retry, as a correctly inflected term reads as missing to the glossary check.
         */
        blocking: boolean;
      }
  );

/** Runs every accept check on one fresh translation. */
export async function checkTranslation(
  input: TranslationFileSettings & {
    sourceText: string;
    translatedText: string;
    sourceLocale: string;
    targetLocale: string;
    glossaryTerms: readonly GlossaryTermConstraint[];
  },
  validate: ValidateSegment = validateWithGoSvc,
): Promise<TranslationCheck> {
  if (isUntranslatedCopy(input)) {
    return {
      ok: false,
      problems: [
        "The translation is a copy of the source text. Translate it into the target language.",
      ],
      copy: true,
      blocking: true,
      failed: [],
      formatUnavailable: false,
    };
  }
  const glossary = glossaryProblems({
    sourceText: input.sourceText,
    translatedText: input.translatedText,
    terms: glossaryTermsForTargetLocale(input.glossaryTerms, input.targetLocale),
  });
  const format = await formatCheck(input, validate);
  const record: TranslationCheckRecord = {
    failed: [
      ...format.failed,
      ...(glossary.length > 0
        ? [{ id: GLOSSARY_CHECK_ID, status: "warn" as const, category: "glossary" }]
        : []),
    ],
    formatUnavailable: format.unavailable,
  };
  if (glossary.length === 0 && format.problems.length === 0) return { ok: true, ...record };
  return {
    ok: false,
    problems: [...glossary, ...format.problems],
    copy: false,
    blocking: format.problems.length > 0,
    ...record,
  };
}

/** The string description with the rejected answer's problems added, for one retry. */
export function withRetryFeedback(
  context: string | undefined,
  problemsByLocale: ReadonlyMap<string, readonly string[]>,
): string {
  const lines = [...problemsByLocale].flatMap(([locale, problems]) =>
    problems.map((problem) => `- ${locale}: ${problem}`),
  );
  return [
    context?.trim() ?? "",
    "Your previous translation was rejected. Translate again and fix these problems:",
    ...lines,
  ]
    .filter(Boolean)
    .join("\n");
}
