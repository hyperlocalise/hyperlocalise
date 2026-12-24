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
import type { ContentEditorSegmentIntelligence } from "@/components/content-editor/shared/types";

import { PROJECT_WORDS } from "./project-words";

export type SuggestionOrigin = "glossary" | "memory" | "ai" | "placeholder" | "project";
export type Suggestion = { text: string; origin: SuggestionOrigin; detail?: string };
export type Match = {
  suggestions: Suggestion[];
  /** How many characters before the cursor an accepted suggestion replaces. */
  typedLength: number;
};
export type Vocabulary = {
  words: Suggestion[];
  sentences: string[][];
  spaceless: boolean;
  locale: string;
};

const WORD = /\p{L}[\p{L}\p{M}\p{N}]*(?:['’-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;
const WORD_CHARACTER = /[\p{L}\p{M}\p{N}]/u;
const PLACEHOLDER = /\{[\w.]+\}/g;
const MIN_CHARACTERS_SAVED = 2;
const MAX_SUGGESTIONS = 5;

function wordsOf(text: string, locale: string, spaceless: boolean) {
  const plain = text.replace(PLACEHOLDER, " ");
  if (!spaceless) return plain.match(WORD) ?? [];
  return [...new Intl.Segmenter(locale, { granularity: "word" }).segment(plain)]
    .filter((part) => part.isWordLike)
    .map((part) => part.segment);
}

/** Everything the editor already knows about this string: no new request while typing. */
export function buildVocabulary(
  source: string,
  locale: string,
  intelligence: ContentEditorSegmentIntelligence,
): Vocabulary {
  const spaceless = /^(ja|zh|th|lo|km|my)\b/.test(locale);
  const seen = new Set<string>();
  const words: Suggestion[] = [];
  const forbidden = new Set(
    intelligence.glossaryTerms.filter((t) => t.forbidden).map((t) => t.target.toLowerCase()),
  );
  const add = (word: Suggestion) => {
    const key = word.text.toLowerCase();
    if (seen.has(key) || forbidden.has(key)) return;
    seen.add(key);
    words.push(word);
  };
  for (const term of intelligence.glossaryTerms) {
    if (!term.forbidden) add({ text: term.target, origin: "glossary", detail: term.source });
  }
  const sentences: string[][] = [];
  if (intelligence.aiSuggestion) {
    const found = wordsOf(intelligence.aiSuggestion, locale, spaceless);
    sentences.push(found);
    for (const text of found) add({ text, origin: "ai" });
  }
  for (const match of intelligence.translationMemoryMatches ?? []) {
    const found = wordsOf(match.targetText, locale, spaceless);
    sentences.push(found);
    for (const text of found) add({ text, origin: "memory", detail: `${match.matchPercent}%` });
  }
  for (const text of source.match(PLACEHOLDER) ?? []) add({ text, origin: "placeholder" });
  return { words, sentences, spaceless, locale };
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC").toLowerCase();

/** The longest end of `before` that `word` starts with. */
function typedPart(before: string, word: string, spaceless: boolean, ignoreAccents: boolean) {
  const same = ignoreAccents ? fold : (text: string) => text.toLowerCase();
  for (let length = Math.min(before.length, word.length); length > 0; length -= 1) {
    const start = before.length - length;
    const startsWord =
      spaceless ||
      !WORD_CHARACTER.test(before[start]) ||
      !WORD_CHARACTER.test(before[start - 1] ?? " ");
    if (startsWord && same(before.slice(start)) === same(word.slice(0, length))) return length;
  }
  return 0;
}

const count = (text: string, word: string) =>
  text.toLowerCase().split(word.toLowerCase()).length - 1;

/** Whether one of the string's sentences has `word` right after the words in `before`. */
function follows(vocabulary: Vocabulary, before: string, word: string) {
  const previous = before.match(WORD)?.at(-1)?.toLowerCase();
  const wanted = ` ${[previous, word.toLowerCase()].filter(Boolean).join(" ")} `;
  return vocabulary.sentences.some((sentence) => {
    const text = ` ${sentence.join(" ").toLowerCase()} `;
    return previous ? text.includes(wanted) : text.startsWith(wanted);
  });
}

const FOLDED = Object.fromEntries(
  Object.entries(PROJECT_WORDS).map(([locale, words]) => [
    locale,
    words.map((text) => ({ text, plain: text.toLowerCase(), folded: fold(text) })),
  ]),
);

function projectWords(
  vocabulary: Vocabulary,
  before: string,
  minTyped: number,
  ignoreAccents: boolean,
): Match | null {
  const words = FOLDED[vocabulary.locale.split("-")[0]] ?? [];
  const tails = vocabulary.spaceless
    ? [5, 4, 3, 2]
        .filter((length) => before.length >= length)
        .map((length) => before.slice(-length))
    : [before.match(/[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*$/u)?.[0] ?? ""];
  for (const typed of tails) {
    if (typed.length < minTyped) continue;
    const wanted = ignoreAccents ? fold(typed) : typed.toLowerCase();
    const suggestions = words
      .filter(
        (word) =>
          (ignoreAccents ? word.folded : word.plain).startsWith(wanted) &&
          word.text.length - typed.length >= MIN_CHARACTERS_SAVED,
      )
      .slice(0, MAX_SUGGESTIONS)
      .map(({ text }): Suggestion => ({
        text: typed[0] !== typed[0].toLowerCase() ? text[0].toUpperCase() + text.slice(1) : text,
        origin: "project",
      }));
    if (suggestions.length > 0) return { suggestions, typedLength: typed.length };
  }
  return null;
}

export function suggest(
  vocabulary: Vocabulary,
  before: string,
  after: string,
  { minTyped, ignoreAccents }: { minTyped: number; ignoreAccents: boolean },
): Match | null {
  if (!vocabulary.spaceless && WORD_CHARACTER.test(after[0] ?? "")) return null;
  const found = vocabulary.words
    .map((word, order) => {
      const typed = typedPart(before, word.text, vocabulary.spaceless, ignoreAccents);
      const needed = word.origin === "placeholder" || vocabulary.spaceless ? 1 : minTyped;
      if (typed < needed || word.text.length - typed < MIN_CHARACTERS_SAVED) return null;
      const first = before[before.length - typed];
      const text =
        first !== first.toLowerCase() ? word.text[0].toUpperCase() + word.text.slice(1) : word.text;
      return {
        ...word,
        text,
        typed,
        order,
        used: count(before + after, word.text),
        expected: follows(vocabulary, before.slice(0, before.length - typed), word.text),
      };
    })
    .filter((word) => word !== null);
  const common = projectWords(vocabulary, before, minTyped, ignoreAccents);
  if (found.length === 0) return common;
  const typedLength = Math.max(...found.map((word) => word.typed));
  const suggestions = found
    .filter((word) => word.typed === typedLength)
    // A word that is already in the translation is less likely to be wanted again.
    .toSorted(
      (a, b) => a.used - b.used || Number(b.expected) - Number(a.expected) || a.order - b.order,
    )
    .slice(0, MAX_SUGGESTIONS);
  // The string's own words come first; everyday words of the project fill the rest.
  if (common?.typedLength === typedLength) {
    const known = new Set(suggestions.map((word) => word.text.toLowerCase()));
    suggestions.push(
      ...common.suggestions
        .filter((word) => !known.has(word.text.toLowerCase()))
        .slice(0, MAX_SUGGESTIONS - suggestions.length)
        .map((word) => ({ ...suggestions[0], detail: undefined, ...word })),
    );
  }
  return { suggestions, typedLength };
}

/** What usually follows the last word, in the matches and the AI suggestion for this string. */
export function suggestNext(vocabulary: Vocabulary, before: string, after: string): Match | null {
  if (vocabulary.spaceless || after.trim() || (before && !/\s$/.test(before))) return null;
  const last = before.match(WORD)?.at(-1)?.toLowerCase();
  // A sentence that ended, or a placeholder, says nothing about the next word.
  if (before && (!last || !before.trimEnd().toLowerCase().endsWith(last))) return null;
  const suggestions: Suggestion[] = [];
  for (const sentence of vocabulary.sentences) {
    sentence.forEach((text, index) => {
      if (index !== 0 && sentence[index - 1].toLowerCase() !== last) return;
      if (index === 0 && last) return;
      if (suggestions.some((item) => item.text.toLowerCase() === text.toLowerCase())) return;
      const known = vocabulary.words.find((word) => word.text.toLowerCase() === text.toLowerCase());
      suggestions.push({ origin: "ai", ...known, text });
    });
  }
  return suggestions.length > 0
    ? { suggestions: suggestions.slice(0, MAX_SUGGESTIONS), typedLength: 0 }
    : null;
}
