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
/** A part of a text, as positions in it. The end is not included. */
export type SearchRange = { start: number; end: number };

/** Finds what a search found in a text: ordered, and never overlapping. */
export type SearchMatcher = (text: string) => readonly SearchRange[];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A letter can be one character or two, such as "é", and either way it reads the same. */
function spellings(phrase: string): string {
  return [...new Set([phrase, phrase.normalize("NFC"), phrase.normalize("NFD")])]
    .map(escapeRegExp)
    .join("|");
}

const WORD_CHARACTER = "[\\p{L}\\p{Nd}\\p{M}_]";

function patternMatcher(pattern: RegExp): SearchMatcher {
  return (text) =>
    Array.from(text.matchAll(pattern), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
    }));
}

/**
 * For strings and translation memory: the words as they were typed, one after the other, in capitals
 * or not. Null when there is nothing to look for.
 */
export function phraseMatcher(
  query: string,
  { wholeWord = false }: { wholeWord?: boolean } = {},
): SearchMatcher | null {
  const phrase = query.trim();
  if (!phrase) return null;
  const pattern = `(?:${spellings(phrase)})`;
  return patternMatcher(
    new RegExp(
      wholeWord ? `(?<!${WORD_CHARACTER})${pattern}(?!${WORD_CHARACTER})` : pattern,
      "giu",
    ),
  );
}

/** For names, such as jobs and projects: every word on its own, in any order. */
export function wordsMatcher(query: string): SearchMatcher | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  // The longest first, or "pro" would leave the end of "project" out when both are typed.
  const pattern = words
    .toSorted((first, second) => second.length - first.length)
    .map(spellings)
    .join("|");
  return patternMatcher(new RegExp(pattern, "giu"));
}

/**
 * Whether texts hold every word that was typed, in any order: how lists of named things search.
 * `texts` is all that the list searches of one row.
 */
export function matchesWords(
  query: string,
  texts: readonly (string | null | undefined)[],
): boolean {
  const searched = texts.join("\n").normalize("NFC").toLocaleLowerCase();
  return query
    .normalize("NFC")
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((word) => searched.includes(word));
}

/** The ranges within a part of a text, as positions in that part. */
export function clipRanges(
  ranges: readonly SearchRange[],
  start: number,
  end: number,
): SearchRange[] {
  return ranges
    .filter((range) => range.start < end && range.end > start)
    .map((range) => ({
      start: Math.max(range.start, start) - start,
      end: Math.min(range.end, end) - start,
    }));
}

/** How much of a text stands before the match, so that the match shows in a short line. */
const EXCERPT_LEAD = 14;

/** A text from shortly before its first match, for a place with room for one line. */
export function searchExcerpt(text: string, ranges: readonly SearchRange[]): string {
  const first = ranges[0]?.start ?? 0;
  if (first <= EXCERPT_LEAD) return text;
  const from = first - EXCERPT_LEAD;
  const space = text.slice(from, first).search(/\s/);
  // Without a space nearby, as in Chinese, the cut goes between two whole characters.
  const lead =
    space < 0
      ? text.slice(from, first).replace(/^[\p{M}\udc00-\udfff]+/u, "")
      : text.slice(from + space, first).trimStart();
  return `…${lead}${text.slice(first)}`;
}
