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
import { stripInternalMarkupSentinels } from "@/components/content-editor/message-format/content-editor-internal-markup";
import type { ContentEditorSegmentIntelligence } from "@/components/content-editor/shared/types";

export type WordOrigin = "glossary" | "ai" | "memory" | "placeholder" | "project";

export type WordSuggestion = {
  text: string;
  origin: WordOrigin;
  /** The glossary term's source. */
  sourceTerm?: string;
  /** How close the translation memory match is, from 0 to 100. */
  matchPercent?: number;
};

export type WordMatch = {
  suggestions: WordSuggestion[];
  /** How many characters before the cursor an accepted word replaces. */
  typedLength: number;
};

/** A word of the project's other translations, with the form that typing is compared to. */
export type ProjectWord = { text: string; folded: string };

export type Vocabulary = {
  /** The string's own words, best origin first. */
  words: WordSuggestion[];
  /** The AI suggestion and the memory matches, as words in order. */
  sentences: string[][];
  projectWords: readonly ProjectWord[];
  /** Banned glossary terms, in lower case. */
  forbidden: ReadonlySet<string>;
  language: Language;
};

type Language = { locale: string | undefined; spaceless: boolean };

const WORD = /\p{L}[\p{L}\p{M}\p{N}]*(?:['’-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;
const WORD_CHARACTER = /[\p{L}\p{M}\p{N}]/u;
const WORD_BEING_TYPED = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*$/u;
/** Markup, addresses and placeholders: not words to offer. */
const NOT_WORDS =
  /<[^<>]*>|\S*(?::\/\/|www\.|@)\S*|\{\{?[^{}\s]*\}?\}|%(?:\d+\$)?[-+0-9.]*[a-z@]/giu;
/** The start of a plural or select message, and the keywords before each of its forms. */
const ICU_ARGUMENT = /\{\s*[\w.]+\s*,\s*(?:plural|select|selectordinal)\s*,(?:\s*offset:\d+)?/giu;
const ICU_SELECTOR = /(?:=\d+|\b(?:zero|one|two|few|many|other))\s*\{/gu;
/** Languages written without spaces between words. */
const SPACELESS_LANGUAGES = new Set(["ja", "zh", "yue", "th", "lo", "km", "my"]);

const MIN_TYPED = 2;
const MIN_CHARACTERS_SAVED = 2;
const MAX_SUGGESTIONS = 5;
/** The longest beginning of a word that is looked up in a language without spaces. */
const MAX_SPACELESS_TYPED = 5;

function languageOf(targetLocale: string): Language {
  const tag = targetLocale.replaceAll("_", "-");
  let locale: string | undefined;
  try {
    locale = Intl.getCanonicalLocales(tag)[0];
  } catch {
    // A customer's own locale code that is no language tag: the browser's rules do.
  }
  return { locale, spaceless: SPACELESS_LANGUAGES.has(tag.split("-")[0]!.toLowerCase()) };
}

function withoutMarkup(text: string) {
  const plain = stripInternalMarkupSentinels(text);
  const message = plain.replace(ICU_ARGUMENT, " ");
  return (message === plain ? plain : message.replace(ICU_SELECTOR, " ")).replace(NOT_WORDS, " ");
}

const segmenters = new Map<string | undefined, Intl.Segmenter>();

function wordsOf(text: string, { locale, spaceless }: Language): string[] {
  const plain = withoutMarkup(text);
  if (!spaceless) return plain.match(WORD) ?? [];
  let segmenter = segmenters.get(locale);
  if (!segmenter) {
    segmenter = new Intl.Segmenter(locale, { granularity: "word" });
    segmenters.set(locale, segmenter);
  }
  return [...segmenter.segment(plain)]
    .filter((part) => part.isWordLike)
    .map(({ segment }) => segment);
}

/** Compares without case and accents, so `uber` finds `über`. */
function fold(text: string, { locale }: Language) {
  return text.toLocaleLowerCase(locale).normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
}

/**
 * The words of the project's other translations, most used first. A word that also stands inside a
 * sentence is offered as it is written there, not with the capital that starts a sentence.
 */
export function collectProjectWords(
  translations: Iterable<string>,
  targetLocale: string,
): ProjectWord[] {
  const language = languageOf(targetLocale);
  const words = new Map<string, { count: number; forms: Map<string, number> }>();
  for (const translation of translations) {
    wordsOf(translation, language).forEach((text, index) => {
      // Two typed characters and two saved: shorter words are never offered.
      if (text.length < MIN_TYPED + MIN_CHARACTERS_SAVED) return;
      const key = text.toLocaleLowerCase(language.locale);
      const word = words.get(key) ?? { count: 0, forms: new Map<string, number>() };
      word.count += 1;
      word.forms.set(text, (word.forms.get(text) ?? 0) + (index === 0 ? 0.001 : 1));
      words.set(key, word);
    });
  }
  return [...words.values()]
    .toSorted((a, b) => b.count - a.count)
    .map(({ forms }) => {
      const text = [...forms].reduce((best, form) => (form[1] > best[1] ? form : best))[0];
      return { text, folded: fold(text, language) };
    });
}

/** Everything the editor already knows about a string. Typing asks the server for nothing. */
export function buildVocabulary({
  targetLocale,
  intelligence,
  placeholders,
  projectWords,
}: {
  targetLocale: string;
  intelligence: ContentEditorSegmentIntelligence | null;
  /** The source's placeholders, as they are written. */
  placeholders: readonly string[];
  projectWords: readonly ProjectWord[];
}): Vocabulary {
  const language = languageOf(targetLocale);
  const terms = intelligence?.glossaryTerms ?? [];
  const lower = (text: string) => text.toLocaleLowerCase(language.locale);
  const forbidden = new Set(
    terms.filter((term) => term.forbidden).map((t) => lower(t.target.trim())),
  );
  const seen = new Set<string>();
  const words: WordSuggestion[] = [];
  const add = (word: WordSuggestion) => {
    // Imported terms can have spaces around them, or a line break inside.
    const text = word.text.trim().replace(/\s+/gu, " ");
    const key = lower(text);
    if (!key || seen.has(key) || forbidden.has(key)) return;
    seen.add(key);
    words.push({ ...word, text });
  };

  for (const term of terms) {
    if (!term.forbidden) add({ text: term.target, origin: "glossary", sourceTerm: term.source });
  }
  const sentences: string[][] = [];
  const addSentence = (sentence: string, word: Omit<WordSuggestion, "text">) => {
    const found = wordsOf(sentence, language);
    sentences.push(found);
    for (const text of found) add({ text, ...word });
  };
  if (intelligence?.aiSuggestion) addSentence(intelligence.aiSuggestion, { origin: "ai" });
  for (const { targetText, matchPercent } of intelligence?.translationMemoryMatches ?? []) {
    addSentence(targetText, { origin: "memory", matchPercent });
  }
  for (const text of placeholders) add({ text, origin: "placeholder" });
  return { words, sentences, projectWords, forbidden, language };
}

/** The longest end of `before` that `word` starts with, as a number of characters. */
function typedPart(before: string, word: WordSuggestion, language: Language) {
  const anywhere = language.spaceless || word.origin === "placeholder";
  for (let length = Math.min(before.length, word.text.length); length > 0; length -= 1) {
    const start = before.length - length;
    const startsWord =
      anywhere ||
      !WORD_CHARACTER.test(before[start]!) ||
      !WORD_CHARACTER.test(before[start - 1] ?? " ");
    if (
      startsWord &&
      fold(before.slice(start), language) === fold(word.text.slice(0, length), language)
    ) {
      return length;
    }
  }
  return 0;
}

/** Whether `text` starts with what was typed, accents included. */
function startsExactly(text: string, typed: string, { locale }: Language) {
  return text.toLocaleLowerCase(locale).startsWith(typed.toLocaleLowerCase(locale));
}

/** Keeps the capitals people typed: `Ein` gives `Einstellungen`, `EIN` gives `EINSTELLUNGEN`. */
function withTypedCapitals(text: string, typed: string, { locale }: Language) {
  if (text.startsWith(typed)) return text;
  const upper = typed.toLocaleUpperCase(locale);
  if (typed.length > 1 && typed === upper && typed !== typed.toLocaleLowerCase(locale)) {
    return text.toLocaleUpperCase(locale);
  }
  const [first = ""] = typed;
  if (first === first.toLocaleLowerCase(locale)) return text;
  const [initial = ""] = text;
  return initial.toLocaleUpperCase(locale) + text.slice(initial.length);
}

const occurrences = (text: string, word: string) => text.split(word).length - 1;

/** Whether a match or the AI suggestion has `word` right after the words in `before`. */
function isExpectedNext({ sentences }: Vocabulary, before: string, word: string) {
  const previous = before.match(WORD)?.at(-1)?.toLowerCase();
  const wanted = ` ${[previous, word.toLowerCase()].filter(Boolean).join(" ")} `;
  return sentences.some((sentence) => {
    const text = ` ${sentence.join(" ").toLowerCase()} `;
    return previous ? text.includes(wanted) : text.startsWith(wanted);
  });
}

function matchProjectWords(vocabulary: Vocabulary, before: string): WordMatch | null {
  const { language, projectWords, forbidden } = vocabulary;
  const beginnings = [];
  if (language.spaceless) {
    for (let length = Math.min(MAX_SPACELESS_TYPED, before.length); length >= MIN_TYPED; length--) {
      beginnings.push(before.slice(-length));
    }
  } else {
    beginnings.push(before.match(WORD_BEING_TYPED)?.[0] ?? "");
  }
  for (const typed of beginnings) {
    if (typed.length < MIN_TYPED) continue;
    const wanted = fold(typed, language);
    // Words with the accents as typed come before those without.
    const exact: string[] = [];
    const loose: string[] = [];
    for (const { text, folded } of projectWords) {
      if (!folded.startsWith(wanted) || text.length - typed.length < MIN_CHARACTERS_SAVED) continue;
      if (forbidden.has(text.toLocaleLowerCase(language.locale))) continue;
      (startsExactly(text, typed, language) ? exact : loose).push(text);
      if (exact.length === MAX_SUGGESTIONS) break;
    }
    const suggestions = [...exact, ...loose]
      .slice(0, MAX_SUGGESTIONS)
      .map((text): WordSuggestion => ({
        text: withTypedCapitals(text, typed, language),
        origin: "project",
      }));
    if (suggestions.length > 0) return { suggestions, typedLength: typed.length };
  }
  return null;
}

/** The words that finish what stands before the cursor, or null in the middle of a word. */
export function suggestWords(
  vocabulary: Vocabulary,
  before: string,
  after: string,
): WordMatch | null {
  const { language } = vocabulary;
  if (!language.spaceless && WORD_CHARACTER.test(after[0] ?? "")) return null;

  const written = (before + after).toLocaleLowerCase(language.locale);
  const own = vocabulary.words.flatMap((word, order) => {
    const typedLength = typedPart(before, word, language);
    const needed = word.origin === "placeholder" || language.spaceless ? 1 : MIN_TYPED;
    if (typedLength < needed || word.text.length - typedLength < MIN_CHARACTERS_SAVED) return [];
    const typed = before.slice(-typedLength);
    const suggestion =
      word.origin === "placeholder"
        ? word
        : { ...word, text: withTypedCapitals(word.text, typed, language) };
    return [
      {
        suggestion,
        typedLength,
        order,
        exact: startsExactly(word.text, typed, language),
        used: occurrences(written, word.text.toLocaleLowerCase(language.locale)),
        expected: isExpectedNext(vocabulary, before.slice(0, -typedLength), word.text),
      },
    ];
  });
  const project = matchProjectWords(vocabulary, before);
  if (own.length === 0) return project;

  const typedLength = Math.max(...own.map((word) => word.typedLength));
  const suggestions = own
    .filter((word) => word.typedLength === typedLength)
    // A word that is already in the translation is less likely to be wanted again.
    .toSorted(
      (a, b) =>
        a.used - b.used ||
        Number(b.exact) - Number(a.exact) ||
        Number(b.expected) - Number(a.expected) ||
        a.order - b.order,
    )
    .map((word) => word.suggestion);
  if (project?.typedLength === typedLength) {
    const known = new Set(suggestions.map((word) => word.text.toLowerCase()));
    suggestions.push(...project.suggestions.filter((w) => !known.has(w.text.toLowerCase())));
  }
  return { suggestions: suggestions.slice(0, MAX_SUGGESTIONS), typedLength };
}
