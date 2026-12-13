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
import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";

import { IN_CONTEXT_MEMORY_MATCH_SCORE } from "@/lib/translation/memory-match-score";

export const WORD_COUNT_VERSION = 1;
export const MATCH_BUCKETS = [
  "repetition",
  "101",
  "100",
  "95-99",
  "85-94",
  "75-84",
  "50-74",
  "new",
  "unavailable",
] as const;
export type MatchBucket = (typeof MATCH_BUCKETS)[number];

function literals(elements: MessageFormatElement[]): string {
  return elements
    .map((element) => {
      if (element.type === TYPE.literal) return element.value;
      if (element.type === TYPE.tag) return literals(element.children);
      if (element.type === TYPE.select || element.type === TYPE.plural) {
        return Object.values(element.options)
          .map((option) => literals(option.value))
          .join(" ");
      }
      return " ";
    })
    .join(" ");
}

/**
 * Markup a translator keeps as is: an element tag (`<b>`, `</a>`, `<br/>`, `<x id="1"/>`) or a
 * comment. A tag name follows `<` (or `</`) straight away, so a literal comparison such as
 * `a < b > c` is text, not a tag.
 */
const MARKUP_PATTERN = /<!--[\s\S]*?-->|<\/?[A-Za-z][\w:.-]*(?:\s+[^<>]*?)?\/?>/g;
/** Placeholders of other formats: `{{name}}`, printf `%s` / `%1$d`, `${value}`. */
const OTHER_PLACEHOLDER_PATTERN = /\{\{[^}]*\}\}|%\d*\$?[sdif]|\$\{[^}]*\}/g;
/** A plain `{name}` or `{0}` placeholder, for text that is not an ICU message. */
const SIMPLE_BRACE_PLACEHOLDER_PATTERN = /\{[\w.-]*\}/g;

/**
 * The text a translator translates: tags and placeholders removed, and every option of an ICU
 * plural or select kept. A string that is not a valid ICU message (a PO, XLIFF or plain-text
 * string with a literal `{`) is counted as plain text, with only its simple placeholders removed,
 * so it still has a word count.
 */
function translatableText(source: string): string {
  const cleaned = source.replace(MARKUP_PATTERN, " ").replace(OTHER_PLACEHOLDER_PATTERN, " ");
  try {
    return literals(parse(cleaned, { ignoreTag: true }));
  } catch {
    return cleaned.replace(SIMPLE_BRACE_PLACEHOLDER_PATTERN, " ");
  }
}

/** A segmenter for the locale, or for the default locale when the tag is not valid. */
function segmenter(locale: string, granularity: "word" | "grapheme"): Intl.Segmenter {
  try {
    return new Intl.Segmenter(locale, { granularity });
  } catch {
    return new Intl.Segmenter(undefined, { granularity });
  }
}

export function countSourceWords(source: string, locale: string): number {
  return Array.from(segmenter(locale, "word").segment(translatableText(source))).filter(
    (part) => part.isWordLike,
  ).length;
}

/**
 * Characters of the translatable text, counted as a reader sees them (an emoji or a letter with
 * its accent is one), the usual unit for languages written without spaces. Runs of whitespace,
 * including the gaps left by removed tags and placeholders, count as one space in `withSpaces`.
 */
export function countSourceCharacters(
  source: string,
  locale: string,
): { withoutSpaces: number; withSpaces: number } {
  const characters = Array.from(
    segmenter(locale, "grapheme").segment(translatableText(source).replace(/\s+/gu, " ").trim()),
  );
  const spaces = characters.filter((part) => part.segment === " ").length;
  return { withoutSpaces: characters.length - spaces, withSpaces: characters.length };
}

export function matchBucket(score: number | null, repetition = false): MatchBucket {
  if (repetition) return "repetition";
  if (score === IN_CONTEXT_MEMORY_MATCH_SCORE) return "101";
  if (score === null || !Number.isFinite(score) || score < 0 || score > 100) return "unavailable";
  if (score === 100) return "100";
  if (score >= 95) return "95-99";
  if (score >= 85) return "85-94";
  if (score >= 75) return "75-84";
  if (score >= 50) return "50-74";
  return "new";
}
