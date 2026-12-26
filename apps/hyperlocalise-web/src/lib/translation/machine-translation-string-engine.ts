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
import type { LaraCharacters } from "@/lib/billing/lara-characters";
import {
  failureCauseMessage,
  mainFailureCause,
  sumFailureCounts,
  type FailureCause,
  type FailureCounts,
} from "@/lib/job-events/failure-cause";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { checkTranslation } from "@/lib/translation/accept-translations";
import type {
  StringTranslationFailure,
  StringTranslationGeneratorInput,
  StringTranslationJobResult,
} from "@/lib/translation/domain";

/** Requests in flight at once for one string. All of an account's work shares its rate limit. */
const LANGUAGE_CONCURRENCY = 4;

/** How many languages failed for each cause. */
export function translationFailureCounts(
  failures: readonly StringTranslationFailure[],
): FailureCounts {
  return sumFailureCounts(failures.map(({ cause }) => ({ [cause]: 1 })));
}

/** The engine gave no usable translation in any of the string's languages. */
export class MachineTranslationStringError extends Error {
  constructor(readonly failures: StringTranslationFailure[]) {
    const cause = mainFailureCause(translationFailureCounts(failures));
    super(failureCauseMessage(cause) ?? "The translation engine returned no usable translation");
    this.name = "MachineTranslationStringError";
  }
}

/** For callers that record each language: a string that failed in all of them is no exception. */
export async function reportingEveryEngineFailure(
  translation: Promise<StringTranslationJobResult>,
): Promise<StringTranslationJobResult> {
  try {
    return await translation;
  } catch (error) {
    if (error instanceof MachineTranslationStringError) {
      return { translations: [], failures: error.failures };
    }
    throw error;
  }
}

type LanguageResult = { text: string } | { cause: FailureCause };

/** One engine: how it names languages, is called and is billed. */
export type MachineTranslationBackend = {
  /**
   * How to write a language for the engine, null for one it does not translate. It reads the
   * engine's list once per string; an engine whose list can't be read decides on each request.
   */
  languageCodes: () => Promise<(locale: string, side: "source" | "target") => string | null>;
  translate: (input: { text: string; source: string; target: string }) => Promise<string>;
  /** What to record for a failed request. It also logs it. */
  failureCause: (error: unknown) => FailureCause;
  /** The characters we bill for the languages that came back; none on a workspace's own key. */
  billedCharacters?: (sourceText: string, locales: readonly string[]) => LaraCharacters;
};

/**
 * Translates strings with a machine translation engine instead of a model: one request per target
 * language, each of which can fail on its own. An engine takes no instructions about a rejected
 * answer, so an answer that fails the checks is reported as failed and never asked for again.
 */
export class MachineTranslationStringEngine {
  constructor(private readonly backend: MachineTranslationBackend) {}

  /**
   * Returns the languages that worked, with the rest in `failures`. Throws
   * `MachineTranslationStringError` when none did.
   */
  async translate(input: StringTranslationGeneratorInput): Promise<StringTranslationJobResult> {
    const { sourceText, targetLocales } = input.jobInput;
    const locales = [...new Set(targetLocales)];
    const codeFor = await this.backend.languageCodes();
    const results = await mapWithConcurrency(locales, LANGUAGE_CONCURRENCY, async (locale) => ({
      locale,
      result: await this.translateInto(input, locale, codeFor),
    }));

    const translations: StringTranslationJobResult["translations"] = [];
    const failures: StringTranslationFailure[] = [];
    for (const { locale, result } of results) {
      if ("cause" in result) {
        failures.push({ locale, cause: result.cause });
        continue;
      }
      translations.push({ locale, text: result.text });
    }
    if (translations.length === 0) throw new MachineTranslationStringError(failures);
    return {
      translations,
      ...(this.backend.billedCharacters
        ? {
            laraCharacters: this.backend.billedCharacters(
              sourceText,
              translations.map(({ locale }) => locale),
            ),
          }
        : {}),
      ...(failures.length > 0 ? { failures } : {}),
    };
  }

  private async translateInto(
    input: StringTranslationGeneratorInput,
    locale: string,
    codeFor: (locale: string, side: "source" | "target") => string | null,
  ): Promise<LanguageResult> {
    const { sourceText, sourceLocale, maxLength } = input.jobInput;
    const source = codeFor(sourceLocale, "source");
    const target = codeFor(locale, "target");
    if (!source || !target) return { cause: "model_language_unsupported" };

    let text: string;
    try {
      text = await this.backend.translate({ text: sourceText, source, target });
    } catch (error) {
      return { cause: this.backend.failureCause(error) };
    }
    if (!text.trim()) return { cause: "empty_answer" };
    if (maxLength && text.length > maxLength) return { cause: "answer_rejected" };
    if (input.checkedByCaller) return { text };

    const check = await checkTranslation({
      sourceText,
      translatedText: text,
      sourceLocale,
      targetLocale: locale,
      // A missed term is for the reviewer: an engine can't be told to fix it.
      glossaryTerms: [],
      ...input.fileSettings,
    });
    if (check.ok) return { text };
    return { cause: check.copy ? "answer_rejected" : "validation_failed" };
  }
}
