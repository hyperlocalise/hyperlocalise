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
import { contentLang } from "@/lib/i18n/content-language";
import { messageChips } from "@/packages/strings/showing-messages/message-chips";

/** A part of the text that gets other letters. Offsets are in the text before the change. */
export type LetterCaseEdit = { start: number; end: number; text: string };

type Piece = {
  start: number;
  end: number;
  /** Whether it is the beginning of its word, and starts with a letter. */
  opensWord: boolean;
  /** Whether it belongs to the first word. */
  inFirstWord: boolean;
};

/** Where a series of key presses is. The next press goes on from the text the series started with. */
export type LetterCaseRun = {
  /** Where each part is in the text now. */
  pieces: { start: number; end: number }[];
  /** What each press shows, as the text of each part. */
  steps: string[][];
  /** The step on screen. */
  index: number;
};

type Kept = { start: number; end: number; tag: boolean };

export type LetterCaseOptions = {
  /** The language of the text: Turkish has other capitals than English. */
  locale: string;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: readonly string[];
  /** Where formatting starts inside the text. No part reaches over it. */
  breaks?: readonly number[];
};

/** Breaks when its letters change: `%s`, `%1$d`, a web or email address, `&nbsp;` and `\n`. */
const FIXED_TEXT =
  /%(?:\d+\$|\(\w+\))?[-+#0]*\d*(?:\.\d+)?(?:hh|h|ll|l|q|L|z|t|j)?[a-z@]|\S*(?::\/\/|www\.|\w@\w)\S*|&(?:[a-z]\w*|#x?[\da-f]+);|\\[nrt]/giu;
/** Fixed text that stands between words. The rest is part of a word. */
const BETWEEN_WORDS = /^[&\\]/u;

const LETTER = /^\p{L}/u;
/** Georgian has capitals only for words that are all capitals. */
const NO_FIRST_CAPITAL = /^\p{Script=Georgian}/u;

function supportedLocale(locale: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(contentLang(locale))[0];
  } catch {
    // A customer's own locale code that is no language tag: the browser's rules do.
    return undefined;
  }
}

function keptRanges(text: string, placeholderPatterns?: readonly string[]): Kept[] {
  return [
    ...messageChips(text, { placeholderPatterns }).chips.map(({ start, end, kind }) => ({
      start,
      end,
      tag: kind === "tag",
    })),
    ...Array.from(text.matchAll(FIXED_TEXT), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
      tag: BETWEEN_WORDS.test(match[0]),
    })),
  ];
}

/** The same text and length, with a space for each character of a tag and an x for a placeholder. */
function masked(text: string, kept: readonly Kept[]) {
  return kept.reduce(
    (result, { start, end, tag }) =>
      result.slice(0, start) + (tag ? " " : "x").repeat(end - start) + result.slice(end),
    text,
  );
}

function wordsOf(text: string, locale: string | undefined) {
  return Array.from(new Intl.Segmenter(locale, { granularity: "word" }).segment(text))
    .filter((word) => word.isWordLike)
    .map(({ index, segment }) => ({ start: index, end: index + segment.length }));
}

function capitalizeFirst(text: string, locale: string | undefined) {
  if (NO_FIRST_CAPITAL.test(text)) return text;
  // The Dutch ij is one letter: IJsselmeer.
  const length =
    locale?.split("-")[0] === "nl" && text.startsWith("ij")
      ? 2
      : String.fromCodePoint(text.codePointAt(0)!).length;
  return text.slice(0, length).toLocaleUpperCase(locale) + text.slice(length);
}

/**
 * Starts with the selected text, or with the word at the cursor when `from` and `to` are equal.
 * Null when there is no letter to change.
 */
function startRun(
  text: string,
  from: number,
  to: number,
  { locale: contentLocale, placeholderPatterns, breaks = [] }: LetterCaseOptions,
): LetterCaseRun | null {
  const locale = supportedLocale(contentLocale);
  const kept = keptRanges(text, placeholderPatterns);
  const plain = masked(text, kept);
  let start = from;
  let end = to;
  if (from === to) {
    const touching = wordsOf(plain, locale).filter(
      (word) => word.start <= from && from <= word.end,
    );
    // Between two words without a space, the one after the cursor.
    const word = touching.at(-1);
    if (!word) return null;
    ({ start, end } = word);
  }

  const cuts = [...breaks, ...kept.flatMap((range) => [range.start, range.end])];
  const pieces = wordsOf(plain.slice(start, end), locale).flatMap((word, wordIndex): Piece[] => {
    const wordStart = start + word.start;
    const wordEnd = start + word.end;
    const edges = [
      ...new Set([wordStart, ...cuts.filter((cut) => cut > wordStart && cut < wordEnd), wordEnd]),
    ].toSorted((first, second) => first - second);
    return edges.slice(1).flatMap((pieceEnd, index) => {
      const pieceStart = edges[index]!;
      if (kept.some((range) => range.start <= pieceStart && pieceEnd <= range.end)) return [];
      return [
        {
          start: pieceStart,
          end: pieceEnd,
          opensWord: index === 0 && LETTER.test(text.slice(pieceStart, pieceEnd)),
          inFirstWord: wordIndex === 0,
        },
      ];
    });
  });

  const original = pieces.map((piece) => text.slice(piece.start, piece.end));
  const lower = original.map((part) => part.toLocaleLowerCase(locale));
  const candidates = [
    lower,
    lower.map((part, index) => {
      const { opensWord, inFirstWord } = pieces[index]!;
      return opensWord && inFirstWord ? capitalizeFirst(part, locale) : part;
    }),
    lower.map((part, index) => (pieces[index]!.opensWord ? capitalizeFirst(part, locale) : part)),
    original.map((part) => part.toLocaleUpperCase(locale)),
    // Last, so pressing on brings back a name such as iPhone.
    original,
  ];
  // A press that changes nothing looks broken: one word has no difference between the first letter
  // of the sentence and of each word.
  const steps = [...new Map(candidates.map((step) => [step.join("\n"), step])).values()];
  if (steps.length < 2) return null;
  const now = original.join("\n");
  return {
    pieces: pieces.map((piece) => ({ start: piece.start, end: piece.end })),
    steps,
    index: steps.findIndex((step) => step.join("\n") === now),
  };
}

/**
 * The next letter case for the selected text, or for the word at the cursor: small letters, a
 * capital first, a capital on each word, all capitals, and then the text as it was. Placeholders,
 * tags and addresses stay as they are.
 *
 * Give `previous` when nothing has changed since the last press. The series then goes on from its
 * first text, which matters where capitals lose something: Greek accents, or the ß of Straße.
 */
export function nextLetterCase(
  text: string,
  from: number,
  to: number,
  options: LetterCaseOptions,
  previous?: LetterCaseRun | null,
): { edits: LetterCaseEdit[]; run: LetterCaseRun } | null {
  const run = previous ?? startRun(text, from, to, options);
  if (!run) return null;
  const index = (run.index + 1) % run.steps.length;
  const edits = run.pieces.map(({ start, end }, piece) => ({
    start,
    end,
    text: run.steps[index]![piece]!,
  }));
  let moved = 0;
  const pieces = edits.map((edit) => {
    const start = edit.start + moved;
    moved += edit.text.length - (edit.end - edit.start);
    return { start, end: start + edit.text.length };
  });
  return { edits, run: { ...run, pieces, index } };
}

/** Where a position in the text is after the edits. In a changed word, it keeps its letter. */
export function offsetAfterEdits(edits: readonly LetterCaseEdit[], offset: number): number {
  let moved = 0;
  for (const { start, end, text } of edits) {
    if (offset < end) return offset + moved - Math.max(0, offset - start - text.length);
    moved += text.length - (end - start);
  }
  return offset + moved;
}
