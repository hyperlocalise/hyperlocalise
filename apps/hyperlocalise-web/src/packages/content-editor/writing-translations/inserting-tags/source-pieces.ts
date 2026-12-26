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
import { extractCustomPlaceholderSpans } from "@/lib/i18n/placeholder-patterns";
import {
  ICU_PATTERN,
  isOpeningTag,
  piecesOf,
  tagName,
  type Piece,
} from "@/lib/translation/adapt-memory-translation";

/*
 * Which tags, placeholders and numbers of the source a translation still lacks, and which one a key
 * press inserts. Iris has the same file: change this one first, then copy it.
 */

export type SourcePieceOptions = {
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: readonly string[];
  /** The text is one form of an ICU plural, where `#` stands for the number. */
  isPluralForm?: boolean;
};

/** What to put into the translation: `after` goes behind the selected text. */
export type Insertion = { before: string; after: string };

/** What the last presses did in one text box. */
export type InsertedPieces = {
  sourceText: string;
  /** Pieces that people took back, by where they start in the source. They come last. */
  skipped: Set<number>;
  last: { targetText: string; start: number } | null;
};

const ICU_BLOCK_START = /\{[^{},]*,\s*(?:plural|select|selectordinal)\s*,/g;

/** The zero of each set of digits that translations are commonly written with. */
const DIGIT_ZEROS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0e50, 0xff10];

/** A separator before the last three digits of a group, such as in 1,000 or 1 000. */
const THOUSANDS_SEPARATOR = /(?<=\d)[.,'’ \u00a0\u202f](?=\d{3}(?!\d))/g;

type Span = { start: number; end: number };

function overlapsAny(spans: readonly Span[], { start, end }: Span) {
  return spans.some((span) => start < span.end && span.start < end);
}

/** Plurals and choices. Their braces and numbers are syntax, and each language has its own. */
function icuBlocks(text: string): Span[] {
  if (!ICU_PATTERN.test(text)) return [];
  const blocks: Span[] = [];
  for (const { index: start } of text.matchAll(ICU_BLOCK_START)) {
    if (start < (blocks.at(-1)?.end ?? 0)) continue;
    let depth = 0;
    let end = start;
    do {
      if (text[end] === "{") depth += 1;
      if (text[end] === "}") depth -= 1;
      end += 1;
    } while (depth > 0 && end < text.length);
    blocks.push({ start, end });
  }
  return blocks;
}

/** The tags, placeholders and numbers of a text, in order. */
export function insertablePieces(
  text: string,
  { placeholderPatterns, isPluralForm = false }: SourcePieceOptions = {},
): Piece[] {
  const placeholder = ({ start, end }: Span): Piece => ({
    kind: "placeholder",
    text: text.slice(start, end),
    start,
    end,
    key: `placeholder:${text.slice(start, end)}`,
  });
  const blocks = icuBlocks(text);
  const custom = extractCustomPlaceholderSpans(text, placeholderPatterns);
  const builtIn = piecesOf(text);
  const pounds = isPluralForm
    ? Array.from(text.matchAll(/#/g), ({ index }) => ({ start: index, end: index + 1 }))
    : [];
  return [
    ...custom.map(placeholder),
    ...builtIn.filter((piece) => piece.kind !== "link" && !overlapsAny(custom, piece)),
    ...pounds
      .filter((pound) => !overlapsAny(custom, pound) && !overlapsAny(builtIn, pound))
      .map(placeholder),
  ]
    .filter((piece) => !overlapsAny(blocks, piece))
    .toSorted((first, second) => first.start - second.start);
}

/** The digits as 0 to 9, and Arabic separators as a comma and a dot. */
function withPlainDigits(text: string) {
  return text
    .replaceAll("\u066c", ",")
    .replaceAll("\u066b", ".")
    .replace(/(?![0-9])\p{Nd}/gu, (digit) => {
      const code = digit.codePointAt(0)!;
      const zero = DIGIT_ZEROS.find((first) => code >= first && code < first + 10);
      return zero === undefined ? digit : String(code - zero);
    });
}

function numberKeys(text: string) {
  return piecesOf(text.replace(THOUSANDS_SEPARATOR, ""))
    .filter((piece) => piece.kind === "number")
    .map((piece) => piece.key);
}

/** Takes the first equal value off the list. */
function takeOff(values: string[], value: string) {
  const index = values.indexOf(value);
  if (index >= 0) values.splice(index, 1);
  return index >= 0;
}

/** `<a href="/en">` and `<a href="/fr">` are the same tag: a link can lead somewhere else. */
function tagKey({ text }: Piece) {
  return `${text.startsWith("</") ? "/" : ""}${tagName(text)}`;
}

/** The pieces of the source that the translation has less often, in the order of the source. */
export function missingPieces(
  source: readonly Piece[],
  targetText: string,
  options?: SourcePieceOptions,
): Piece[] {
  const target = insertablePieces(targetText, options);
  const rest = target.filter((piece) => piece.kind !== "number").map((piece) => piece.text);
  // Read apart from the rest: 1,000 may be written as 1.000, 1 000 or ١٬٠٠٠.
  const numbers = numberKeys(withPlainDigits(targetText));
  const exact = source.filter((piece) =>
    piece.kind === "number"
      ? !takeOff(numbers, numberKeys(piece.text)[0] ?? piece.key)
      : !takeOff(rest, piece.text),
  );
  const otherTags = target
    .filter((piece) => piece.kind === "tag" && takeOff(rest, piece.text))
    .map(tagKey);
  return exact.filter((piece) => piece.kind !== "tag" || !takeOff(otherTags, tagKey(piece)));
}

/** What closes an opening tag, or the hidden formatting after this one. Null without a pair. */
function partnerOf(piece: Piece, source: readonly Piece[], sourceText: string): Piece | null {
  const following = source.slice(source.indexOf(piece) + 1);
  if (piece.kind === "markup") {
    // Hidden formatting doesn't say what it opens or closes, only what text it stands around.
    const next = following.find(({ kind }) => kind === "markup");
    return next && sourceText.slice(piece.end, next.start).trim() ? next : null;
  }
  if (piece.kind !== "tag" || !isOpeningTag(piece.text)) return null;
  let depth = 1;
  for (const other of following) {
    if (other.kind !== "tag" || tagName(other.text) !== tagName(piece.text)) continue;
    if (other.text.startsWith("</")) depth -= 1;
    else if (isOpeningTag(other.text)) depth += 1;
    if (depth === 0) return other;
  }
  return null;
}

/**
 * What the next key press inserts: the first piece that the translation lacks, or with text selected
 * the first pair of tags. A piece that people just took back is not offered again before the others.
 */
export function nextInsertion({
  sourceText,
  source,
  targetText,
  hasSelection,
  options,
  previous,
}: {
  sourceText: string;
  source: readonly Piece[];
  targetText: string;
  hasSelection: boolean;
  options?: SourcePieceOptions;
  /** What this returned as `inserted` for the last press. */
  previous: InsertedPieces | null;
}): { insertion: Insertion; inserted: InsertedPieces } | null {
  const goesOn = previous?.sourceText === sourceText ? previous : null;
  let skipped = new Set(goesOn?.skipped);
  if (goesOn?.last?.targetText === targetText) skipped.add(goesOn.last.start);

  const missing = missingPieces(source, targetText, options);
  if (missing.every((piece) => skipped.has(piece.start))) skipped = new Set();
  const offered = missing.filter((piece) => !skipped.has(piece.start));
  const insert = (piece: Piece, partner?: Piece) => ({
    insertion: { before: piece.text, after: partner?.text ?? "" },
    inserted: { sourceText, skipped, last: { targetText, start: piece.start } },
  });
  if (hasSelection) {
    for (const piece of offered) {
      const partner = partnerOf(piece, source, sourceText);
      if (partner && missing.includes(partner)) return insert(piece, partner);
    }
  }
  return offered[0] ? insert(offered[0]) : null;
}

const isTagOrPlaceholder = (piece: Piece) => piece.kind !== "number";

/** The missing tags and placeholders, without the numbers. */
export function missingTags(
  source: readonly Piece[],
  targetText: string,
  options?: SourcePieceOptions,
): Piece[] {
  return missingPieces(source, targetText, options).filter(isTagOrPlaceholder);
}

/** What to delete for a text without tags and placeholders. No two spaces stay behind. */
export function tagRanges(text: string, options?: SourcePieceOptions): Span[] {
  const ranges: Span[] = [];
  for (const { start, end } of insertablePieces(text, options).filter(isTagOrPlaceholder)) {
    const previous = ranges.at(-1);
    if (previous?.end === start) previous.end = end;
    else ranges.push({ start, end });
  }
  return ranges.map(({ start, end }) => {
    const spaceBefore = start === 0 || text[start - 1] === " ";
    return { start, end: spaceBefore && text[end] === " " ? end + 1 : end };
  });
}
