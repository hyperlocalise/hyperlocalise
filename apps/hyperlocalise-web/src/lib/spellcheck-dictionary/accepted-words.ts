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
  capResolvedSpellcheckWords,
  foldSpellcheckWord,
  normalizeSpellcheckWord,
} from "./normalize-word";

/** The dictionary words a check accepts for one locale. */
export type AcceptedSpellcheckWords = {
  /** Every accepted word, including the case-sensitive ones. */
  words: string[];
  /** The entries of `words` accepted only as written. */
  caseSensitiveWords: string[];
};

export function capAcceptedSpellcheckWords(input: {
  words: readonly string[];
  caseSensitiveWords?: readonly string[];
}): AcceptedSpellcheckWords {
  const caseSensitive = new Set(input.caseSensitiveWords);
  const words = capResolvedSpellcheckWords(input.words, caseSensitive);
  return { words, caseSensitiveWords: words.filter((word) => caseSensitive.has(word)) };
}

/** Tells whether the words accept a flagged token, as go-svc's spellcheck does. */
export function createSpellcheckWordMatcher(input: {
  words: readonly string[];
  caseSensitiveWords?: readonly string[];
}): (token: string) => boolean {
  const caseSensitive = new Set(input.caseSensitiveWords);
  const exact = new Set<string>();
  const folded = new Set<string>();
  for (const word of input.words) {
    const entry = normalizeSpellcheckWord(word);
    if (!entry) continue;
    if (caseSensitive.has(word)) exact.add(entry.word);
    else folded.add(entry.wordNormalized);
  }
  return (token) => {
    if (exact.size === 0 && folded.size === 0) return false;
    const entry = normalizeSpellcheckWord(token);
    return Boolean(entry && (exact.has(entry.word) || folded.has(entry.wordNormalized)));
  };
}

const LETTER_OR_DIGIT = "\\p{L}\\p{M}\\p{Nd}_";
/** Joins two words into one, as in "l'heure" or "semi-final": a phrase does not end next to it. */
const WORD_JOINER = "'’ʼʻ\\-\u2010\u2011";

function boundedPattern(entry: string, boundary: string, flags: string): RegExp {
  const pattern = entry
    .split(" ")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  return new RegExp(`(?<![${boundary}])${pattern}(?![${boundary}])`, flags);
}

/**
 * Tells whether accepted phrases, such as "Hyper Localise" or "Node.js", cover every place where
 * a flagged word stands in a text. go-svc decides this for its own checks. This is for a finding of
 * an older scan, so when in doubt, such as in a phrase with tags inside, the word is not covered.
 */
export function createSpellcheckPhraseMatcher(input: {
  words: readonly string[];
  caseSensitiveWords?: readonly string[];
}): (token: string, text: string) => boolean {
  const caseSensitive = new Set(input.caseSensitiveWords);
  const phrases = input.words.flatMap((word) => {
    const entry = normalizeSpellcheckWord(word);
    return entry && /[ .&\p{Nd}]/u.test(entry.word)
      ? [{ ...entry, matchCase: caseSensitive.has(word) }]
      : [];
  });
  return (token, text) => {
    const word = token.normalize("NFC");
    const folded = foldSpellcheckWord(word);
    const candidates = phrases.filter((phrase) => phrase.wordNormalized.includes(folded));
    if (candidates.length === 0) return false;
    const flagged = boundedPattern(word, LETTER_OR_DIGIT, "u");
    let rest = text.normalize("NFC");
    if (!flagged.test(rest)) return false;
    for (const phrase of candidates) {
      rest = rest.replace(
        boundedPattern(phrase.word, LETTER_OR_DIGIT + WORD_JOINER, phrase.matchCase ? "gu" : "giu"),
        "\0",
      );
    }
    return !flagged.test(rest);
  };
}

/**
 * Tells whether accepted words cover every place where a flagged run of characters stands in a text
 * without spaces, such as Chinese, where a word has no boundaries to look for. A correction often
 * names only one character of a word.
 */
export function createUnspacedSpellcheckWordMatcher(input: {
  words: readonly string[];
}): (token: string, text: string) => boolean {
  const words = input.words.flatMap((word) => normalizeSpellcheckWord(word)?.word ?? []);
  return (token, text) => {
    const flagged = token.normalize("NFC");
    let rest = text.normalize("NFC");
    if (!flagged || !rest.includes(flagged)) return false;
    for (const word of words) {
      if (word.includes(flagged)) rest = rest.replaceAll(word, "\0");
    }
    return !rest.includes(flagged);
  };
}

/**
 * The written language of a locale: its language and script. Locales of one group are regional
 * variants of each other, such as en-US and en-GB; zh-CN and zh-TW are not. Keep it in step with
 * go-svc's dictionaryLocaleGroup.
 */
export function spellcheckLocaleGroup(locale: string): string | null {
  try {
    const parsed = new Intl.Locale(locale.replaceAll("_", "-")).maximize();
    return `${parsed.language}-${parsed.script ?? ""}`;
  } catch {
    return null;
  }
}

export function normalizeSpellcheckLocale(locale: string): string {
  return locale.toLowerCase().replaceAll("_", "-");
}

export type SpellcheckWordRow = {
  dictionaryId: string;
  locale: string;
  word: string;
  matchCase: boolean;
  /** The dictionary shares this locale's words with its regional variants. */
  shared: boolean;
};

/**
 * Resolves the words of a project's dictionaries for each target locale, keyed by
 * `normalizeSpellcheckLocale`. Rows come in dictionary priority order. The rules are those of
 * go-svc's dictionaryRowsForLocale and dictionaryWordWinners.
 */
export function acceptedSpellcheckWordsByLocale(
  rows: readonly SpellcheckWordRow[],
  targetLocales: readonly string[],
): Map<string, AcceptedSpellcheckWords> {
  const rowsByLocale = new Map<string, SpellcheckWordRow[]>();
  for (const row of rows) {
    const key = normalizeSpellcheckLocale(row.locale);
    const existing = rowsByLocale.get(key);
    if (existing) existing.push(row);
    else rowsByLocale.set(key, [row]);
  }
  const groups = new Map([...rowsByLocale.keys()].map((key) => [key, spellcheckLocaleGroup(key)]));
  const entryKey = (row: SpellcheckWordRow) =>
    `${row.dictionaryId}\0${foldSpellcheckWord(row.word)}`;

  const resolved = new Map<string, AcceptedSpellcheckWords>();
  for (const target of new Set(targetLocales.map(normalizeSpellcheckLocale))) {
    const own = rowsByLocale.get(target) ?? [];
    const ownEntries = new Set(own.map(entryKey));
    const group = spellcheckLocaleGroup(target);
    const applicable = [...own];
    for (const [locale, localeRows] of rowsByLocale) {
      if (locale === target || group === null || groups.get(locale) !== group) continue;
      for (const row of localeRows) {
        // The variant's own entry replaces the shared one.
        if (row.shared && !ownEntries.has(entryKey(row))) applicable.push(row);
      }
    }
    if (applicable.length === 0) continue;

    // One entry per word accepted in any casing, so other casings don't use up the word limit.
    const anyCase = new Map<string, string>();
    for (const row of applicable) {
      const folded = foldSpellcheckWord(row.word);
      if (!row.matchCase && !anyCase.has(folded)) anyCase.set(folded, row.word);
    }
    // What one dictionary accepts in any casing is accepted, whatever Match case says in another.
    const caseSensitiveWords = new Set(
      applicable
        .filter((row) => row.matchCase && !anyCase.has(foldSpellcheckWord(row.word)))
        .map((row) => row.word),
    );
    resolved.set(
      target,
      capAcceptedSpellcheckWords({
        words: [...anyCase.values(), ...caseSensitiveWords],
        caseSensitiveWords: [...caseSensitiveWords],
      }),
    );
  }
  return resolved;
}
