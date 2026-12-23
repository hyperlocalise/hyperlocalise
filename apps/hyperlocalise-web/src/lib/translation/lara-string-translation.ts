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
  failureCauseMessage,
  mainFailureCause,
  sumFailureCounts,
  type FailureCause,
  type FailureCounts,
} from "@/lib/job-events/failure-cause";
import { addLaraCharacters, type LaraCharacters } from "@/lib/billing/lara-characters";
import { recordLaraUsage, type LaraUsage } from "@/lib/billing/lara-usage";
import type { DatabaseClient } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import type { LaraClient } from "@/lib/providers/lara/lara-client";
import { laraEngines, type LaraEngineId } from "@/lib/providers/lara/lara-engines";
import { LaraError } from "@/lib/providers/lara/lara-error";
import { laraLanguageFor } from "@/lib/providers/lara/lara-languages";
import { checkTranslation } from "@/lib/translation/accept-translations";
import type {
  StringTranslationFailure,
  StringTranslationGeneratorInput,
  StringTranslationJobResult,
} from "@/lib/translation/domain";
import { classifyModelFailure } from "@/lib/translation/model-failure";

const logger = createLogger("lara-string-translation");

/** Requests in flight at once for one string. Every workspace shares our account's rate limit. */
const LANGUAGE_CONCURRENCY = 4;

/** How many languages failed for each cause. */
export function translationFailureCounts(
  failures: readonly StringTranslationFailure[],
): FailureCounts {
  return sumFailureCounts(failures.map(({ cause }) => ({ [cause]: 1 })));
}

/** Lara gave no usable translation in any of the string's languages. */
export class LaraStringTranslationError extends Error {
  constructor(readonly failures: StringTranslationFailure[]) {
    const cause = mainFailureCause(translationFailureCounts(failures));
    super(failureCauseMessage(cause) ?? "Lara returned no usable translation");
    this.name = "LaraStringTranslationError";
  }
}

/** For callers that record each language: a string that failed in all of them is no exception. */
export async function reportingEveryLaraFailure(
  translation: Promise<StringTranslationJobResult>,
): Promise<StringTranslationJobResult> {
  try {
    return await translation;
  } catch (error) {
    if (error instanceof LaraStringTranslationError) {
      return { translations: [], failures: error.failures };
    }
    throw error;
  }
}

type LanguageResult = { text: string } | { cause: FailureCause };

/**
 * Translates strings with Lara instead of a model: one request per target language, each of which
 * can fail on its own. Lara takes no instructions about a rejected answer, so an answer that fails
 * the checks is reported as failed and never asked for again.
 */
export class LaraStringTranslationEngine {
  constructor(
    private readonly client: Pick<LaraClient, "translate" | "languages">,
    private readonly engineId: LaraEngineId,
  ) {}

  /**
   * Returns the languages that worked, with the rest in `failures`. Throws
   * `LaraStringTranslationError` when none did.
   */
  async translate(input: StringTranslationGeneratorInput): Promise<StringTranslationJobResult> {
    const { sourceText, targetLocales } = input.jobInput;
    const locales = [...new Set(targetLocales)];
    const listed = await this.listedLanguages();
    const results = await mapWithConcurrency(locales, LANGUAGE_CONCURRENCY, async (locale) => ({
      locale,
      result: await this.translateInto(input, locale, listed),
    }));

    const translations: StringTranslationJobResult["translations"] = [];
    const failures: StringTranslationFailure[] = [];
    let laraCharacters: LaraCharacters = {};
    for (const { locale, result } of results) {
      if ("cause" in result) {
        failures.push({ locale, cause: result.cause });
        continue;
      }
      translations.push({ locale, text: result.text });
      laraCharacters = addLaraCharacters(laraCharacters, this.engineId, locale, sourceText);
    }
    if (translations.length === 0) throw new LaraStringTranslationError(failures);
    return { translations, laraCharacters, ...(failures.length > 0 ? { failures } : {}) };
  }

  /** Null when the list can't be read: Lara then decides on each request. */
  private async listedLanguages(): Promise<string[] | null> {
    try {
      return await this.client.languages();
    } catch (error) {
      reportFailure(error, "Lara's language list could not be read");
      return null;
    }
  }

  private async translateInto(
    input: StringTranslationGeneratorInput,
    locale: string,
    listed: string[] | null,
  ): Promise<LanguageResult> {
    const { sourceText, sourceLocale, maxLength } = input.jobInput;
    const source = laraLanguageFor(sourceLocale, listed);
    const target = laraLanguageFor(locale, listed);
    if (!source || !target) return { cause: "model_language_unsupported" };

    let text: string;
    try {
      [text = ""] = await this.client.translate({
        texts: [sourceText],
        source,
        target,
        reasoningEffort: laraEngines[this.engineId].reasoningEffort,
      });
    } catch (error) {
      reportFailure(error, "Lara translation failed");
      return { cause: classifyModelFailure(error) };
    }
    if (!text.trim()) return { cause: "empty_answer" };
    if (maxLength && text.length > maxLength) return { cause: "answer_rejected" };
    if (input.checkedByCaller) return { text };

    const check = await checkTranslation({
      sourceText,
      translatedText: text,
      sourceLocale,
      targetLocale: locale,
      // A missed term is for the reviewer: Lara can't be told to fix it.
      glossaryTerms: [],
      ...input.fileSettings,
    });
    if (check.ok) return { text };
    return { cause: check.copy ? "answer_rejected" : "validation_failed" };
  }
}

/** Bills the Lara translations a piece of work kept, if any. A record we can't write never fails it. */
export async function billLaraUsage(
  database: DatabaseClient,
  usage: Omit<LaraUsage, "characters"> & { characters: LaraCharacters | null | undefined },
): Promise<void> {
  const { characters, ...work } = usage;
  if (!characters) return;
  const recorded = await recordLaraUsage(database, { ...work, characters });
  if (!recorded.ok) {
    logger.error(
      { workKey: work.workKey, code: recorded.error.code },
      "Lara usage could not be recorded",
    );
  }
}

/** A refused key stops Lara for every workspace and only we can fix it, so it is logged as an error. */
function reportFailure(error: unknown, message: string) {
  const details = {
    code: error instanceof LaraError ? error.code : "unknown",
    statusCode: error instanceof LaraError ? error.statusCode : undefined,
  };
  if (error instanceof LaraError && error.code === "mt_auth_failed") {
    logger.error(details, "Lara refused the managed access key");
    return;
  }
  logger.warn(details, message);
}
