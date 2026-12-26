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

/*
 * Glossary term matching shared by concordance, translation validation and QA. A term matches on
 * token boundaries, so "art" is not found in "start"; case sensitivity follows the term. Keep in
 * step with internal/glossarymatch in Go.
 */

/**
 * Whether `plural` is `singular` with a trailing "s", for regular alphabetic words of at least
 * four letters ("refund"/"refunds", but not "new"/"news").
 */
export function isValidatedTrailingSVariant(singular: string, plural: string) {
  const normalizedSingular = singular.toLocaleLowerCase();
  const normalizedPlural = plural.toLocaleLowerCase();
  return (
    normalizedSingular.length >= 4 &&
    /^[\p{L}]+$/u.test(normalizedSingular) &&
    normalizedPlural === `${normalizedSingular}s`
  );
}

/** Scripts written without spaces between words: Han, kana, Hangul, Thai, Lao, Khmer, Myanmar. */
const UNSPACED_SCRIPT_PATTERN =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

function isConcordanceTermCharacter(character: string | undefined) {
  return character !== undefined && /[\p{L}\p{M}\p{N}_-]/u.test(character);
}

function concordanceTokens(value: string) {
  return value.match(/[\p{L}\p{M}\p{N}_-]+/gu) ?? [];
}

function concordanceTokensMatch(sourceTextToken: string, sourceTermToken: string) {
  if (sourceTextToken === sourceTermToken) {
    return true;
  }

  // Crowdin's concordance search accepts a source-text prefix for longer terms,
  // such as "book" for the glossary term "booking".
  if (
    sourceTextToken.length >= 3 &&
    sourceTermToken.endsWith("ing") &&
    sourceTermToken.startsWith(sourceTextToken)
  ) {
    return true;
  }

  // It also accepts validated singular/plural variations. Crowdin accepts
  // regular alphabetic terms such as "refunds"/"refund" and
  // "nearby airport"/"nearby airports", but not short words such as
  // "new"/"news" or hyphenated terms such as "e-ticket"/"e-tickets".
  if (isValidatedTrailingSVariant(sourceTextToken, sourceTermToken)) {
    return true;
  }
  if (
    !sourceTermToken.endsWith("ing") &&
    isValidatedTrailingSVariant(sourceTermToken, sourceTextToken)
  ) {
    return true;
  }

  return false;
}

/** Whether a normalised term occurs in normalised text on token boundaries. */
function containsOnTokenBoundaries(text: string, term: string) {
  // Scripts written without spaces between words have no token boundaries to match on.
  if (UNSPACED_SCRIPT_PATTERN.test(term)) {
    return text.includes(term);
  }

  let searchStart = 0;
  while (searchStart < text.length) {
    const matchStart = text.indexOf(term, searchStart);
    if (matchStart < 0) {
      break;
    }

    const matchEnd = matchStart + term.length;
    if (
      !isConcordanceTermCharacter(text[matchStart - 1]) &&
      !isConcordanceTermCharacter(text[matchEnd])
    ) {
      return true;
    }

    searchStart = matchEnd;
  }

  return false;
}

/** A source term with the settings that decide which text it matches. */
export type GlossarySourceTerm = {
  sourceTerm: string;
  caseSensitive: boolean;
  /** True when word forms are off: only the term as written matches the source text. */
  exactFormOnly?: boolean;
};

/** Whether `term` matches every text the same term with `other`'s settings matches. */
export function glossarySourceTermCovers(term: GlossarySourceTerm, other: GlossarySourceTerm) {
  return (
    (!term.caseSensitive || (other.caseSensitive && term.sourceTerm === other.sourceTerm)) &&
    (!term.exactFormOnly || other.exactFormOnly === true)
  );
}

/**
 * Whether `sourceText` contains the glossary term on token boundaries. Also accepts the
 * validated English variants Crowdin's concordance accepts (a trailing "s", or a prefix of an
 * "-ing" term). Use it for source text only; target text uses textContainsGlossaryTerm.
 */
export function concordanceSourceContainsTerm(sourceText: string, input: GlossarySourceTerm) {
  const normalizedSourceText = input.caseSensitive ? sourceText : sourceText.toLocaleLowerCase();
  const normalizedSourceTerm = input.caseSensitive
    ? input.sourceTerm
    : input.sourceTerm.toLocaleLowerCase();

  if (!normalizedSourceTerm) {
    return false;
  }
  if (containsOnTokenBoundaries(normalizedSourceText, normalizedSourceTerm)) {
    return true;
  }
  // `exactFormOnly` is a term with "Include word forms" off.
  if (input.exactFormOnly || UNSPACED_SCRIPT_PATTERN.test(normalizedSourceTerm)) {
    return false;
  }

  const sourceTextTokens = concordanceTokens(normalizedSourceText);
  const sourceTermTokens = concordanceTokens(normalizedSourceTerm);
  if (sourceTermTokens.length === 0 || sourceTextTokens.length < sourceTermTokens.length) {
    return false;
  }

  for (let index = 0; index <= sourceTextTokens.length - sourceTermTokens.length; index++) {
    const candidate = sourceTextTokens.slice(index, index + sourceTermTokens.length);
    if (
      candidate.every((sourceTextToken, tokenIndex) =>
        concordanceTokensMatch(sourceTextToken, sourceTermTokens[tokenIndex] ?? ""),
      )
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Whether target `text` contains the glossary term on token boundaries only. The English
 * variants concordance accepts on the source side do not apply, so a forbidden "Shopping" is not
 * found in "Shop" and a preferred "Marketing" is not found in "mark".
 */
export function textContainsGlossaryTerm(
  text: string,
  input: { term: string; caseSensitive: boolean },
) {
  const normalizedText = input.caseSensitive ? text : text.toLocaleLowerCase();
  const normalizedTerm = input.caseSensitive ? input.term : input.term.toLocaleLowerCase();
  return normalizedTerm !== "" && containsOnTokenBoundaries(normalizedText, normalizedTerm);
}

function normalizeGlossaryLocale(locale: string) {
  return locale.trim().replaceAll("_", "-").toLowerCase();
}

/** The language of a locale: `fr` for `fr-FR`. */
export function glossaryLocaleLanguage(locale: string) {
  return normalizeGlossaryLocale(locale).split("-")[0] ?? "";
}

/**
 * The items for a locale: those with exactly that locale (ignoring case and `_` vs `-`), or, when
 * there are none, those with its language alone (`fr` terms for `fr-FR`).
 */
export function filterByGlossaryLocale<T>(
  items: readonly T[],
  locale: string,
  localeOf: (item: T) => string | null | undefined,
): T[] {
  const wanted = normalizeGlossaryLocale(locale);
  const exact = items.filter((item) => normalizeGlossaryLocale(localeOf(item) ?? "") === wanted);
  if (exact.length > 0) {
    return exact;
  }
  const language = glossaryLocaleLanguage(locale);
  if (!language || language === wanted) {
    return [];
  }
  return items.filter((item) => normalizeGlossaryLocale(localeOf(item) ?? "") === language);
}

/** The locales with the language of each (`fr-FR` adds `fr`), for loading fallback terms. */
export function glossaryLocalesWithLanguages(locales: readonly string[]): string[] {
  const all = new Set(locales);
  for (const locale of locales) {
    const language = locale.trim().replaceAll("_", "-").split("-")[0];
    if (language) {
      all.add(language);
    }
  }
  return [...all];
}
