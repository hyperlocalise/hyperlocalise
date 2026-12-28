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
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

/**
 * The parts of a text that are not words: our own markup sentinels, tags, placeholders, links and
 * email addresses, and numbers, one group each. A number is taken apart at every character but a
 * dot or comma, so the parts of a date or time are each a number.
 */
const PIECE_PATTERN = new RegExp(
  [
    `(?<markup>${String.fromCharCode(0x1e)}HL[A-Z]{2}PH_[A-Z0-9]+_[0-9]+${String.fromCharCode(0x1f)})`,
    String.raw`(?<tag></?[A-Za-z0-9][^<>]*>)`,
    String.raw`(?<placeholder>\{\{[^{}]*\}\}|[$%#]?\{[^{}]*\}|%\([A-Za-z0-9_]+\)[sdif]|%(?:[0-9]+\$)?[-+0#]*[0-9]*(?:\.[0-9]+)?(?:hh|h|ll|l|q|z|j|t)?[@sdifuxXoeEgGc])`,
    String.raw`(?<link>https?://[^\t\n\f\r <>"']*[^\t\n\f\r <>"'.,;:!?)]|[A-Za-z0-9_.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)`,
    String.raw`(?<number>[0-9]+(?:[.,][0-9]+)*)`,
  ].join("|"),
  "g",
);

const PIECE_KINDS = ["markup", "tag", "placeholder", "link", "number"] as const;

/** A message with plural or select branches, whose numbers and braces are syntax. */
export const ICU_PATTERN = /,[\t\n\f\r ]*(?:plural|select|selectordinal)[\t\n\f\r ]*,/;

/** A tag taken apart: its closing slash, its name, and the slash of an empty element. */
const TAG_PATTERN = /^<(\/?)([A-Za-z0-9:_-]+)[^<>]*?(\/?)>$/;

const DIGITS_PATTERN = /[0-9]+/g;

/** How long the start of a markup sentinel is that says what the markup stands for. */
const MARKUP_FAMILY_LENGTH = `${String.fromCharCode(0x1e)}HLXXPH`.length;

/** The HTML elements that have no closing tag. */
const VOID_TAGS = new Set("area br col embed hr img input link meta source track wbr".split(" "));

export type Piece = {
  kind: (typeof PIECE_KINDS)[number];
  text: string;
  start: number;
  end: number;
  /**
   * What makes two pieces the same one. A number written with other separators in the translation,
   * such as 1,234.50 and 1.234,50, is the same number.
   */
  key: string;
};

type TagPair = [open: string, close: string];

export function piecesOf(text: string): Piece[] {
  return Array.from(text.matchAll(PIECE_PATTERN), (match) => {
    const kind = PIECE_KINDS.find((name) => match.groups?.[name] !== undefined) ?? "number";
    const piece = match[0];
    const identity = kind === "number" ? (piece.match(DIGITS_PATTERN) ?? []).join(" ") : piece;
    return {
      kind,
      text: piece,
      start: match.index,
      end: match.index + piece.length,
      key: `${kind}:${identity}`,
    };
  });
}

/** The text with each of its pieces replaced. */
function replacePieces(text: string, pieces: Piece[], replace: (piece: Piece) => string): string {
  let out = "";
  let last = 0;
  for (const piece of pieces) {
    out += text.slice(last, piece.start) + replace(piece);
    last = piece.end;
  }
  return out + text.slice(last);
}

/** The text without its pieces, each replaced by a private-use character for its kind. */
function wordsOf(text: string, pieces: Piece[]): string {
  return normalizeTranslationMemorySourceText(
    replacePieces(text, pieces, (piece) =>
      String.fromCharCode(0xe001 + PIECE_KINDS.indexOf(piece.kind)),
    ),
  );
}

/**
 * The words of a string, without the numbers, tags, placeholders and links that
 * `adaptMemoryTranslation` can swap. A search for them finds the entries it can adapt. A string of
 * nothing else, and a message with plural or select branches, is returned as it is.
 */
export function withoutSwappableParts(text: string): string {
  if (ICU_PATTERN.test(text)) return text;
  const words = replacePieces(text, piecesOf(text), () => " ");
  return /[\p{L}\p{N}]/u.test(words) ? words : text;
}

/** 1 for an opening tag, -1 for a closing one, and 0 for one that stands alone. */
function tagShape(tag: string): number {
  const parts = TAG_PATTERN.exec(tag);
  if (!parts || parts[3]) return 0;
  if (parts[1]) return -1;
  return VOID_TAGS.has(parts[2]!.toLowerCase()) ? 0 : 1;
}

export function isOpeningTag(tag: string): boolean {
  return tagShape(tag) === 1;
}

export function tagName(tag: string): string {
  return TAG_PATTERN.exec(tag)?.[2]?.toLowerCase() ?? "";
}

/** Takes off the tags that enclose the whole text, outermost first, each with its closing tag. */
function unwrap(text: string): { tags: TagPair[]; text: string } {
  const tags: TagPair[] = [];
  for (;;) {
    const pieces = piecesOf(text);
    const first = pieces[0];
    const last = pieces.at(-1);
    if (
      pieces.length < 2 ||
      first?.kind !== "tag" ||
      last?.kind !== "tag" ||
      first.start !== 0 ||
      last.end !== text.length ||
      tagShape(first.text) !== 1 ||
      tagShape(last.text) !== -1 ||
      tagName(first.text) !== tagName(last.text)
    ) {
      return { tags, text };
    }
    // The first tag encloses the text only when nothing before the last one closes it.
    let depth = 0;
    for (const piece of pieces.slice(0, -1)) {
      if (piece.kind === "tag") depth += tagShape(piece.text);
      if (depth === 0) return { tags, text };
    }
    if (depth !== 1) return { tags, text };
    tags.push([first.text, last.text]);
    text = text.slice(first.end, last.start);
  }
}

/**
 * Whether one piece can stand where the other does. Two numbers must have their dots and commas in
 * the same places, because the translation keeps its own.
 */
function isSwappable(from: Piece, to: Piece): boolean {
  switch (from.kind) {
    case "number":
      return from.text.replace(DIGITS_PATTERN, "0") === to.text.replace(DIGITS_PATTERN, "0");
    case "markup":
      return from.text.slice(0, MARKUP_FAMILY_LENGTH) === to.text.slice(0, MARKUP_FAMILY_LENGTH);
    case "tag":
      return tagShape(from.text) === tagShape(to.text);
    default:
      return true;
  }
}

/** The new text of a piece of the translation. A number keeps its separators and takes the digits. */
function replacementOf(piece: Piece, next: string): string {
  if (piece.kind !== "number") return next;
  const digits = next.match(DIGITS_PATTERN) ?? [];
  let index = 0;
  return piece.text.replace(DIGITS_PATTERN, () => digits[index++] ?? "");
}

export function countKeys(pieces: Piece[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { key } of pieces) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

function swapPieces(source: string, entrySource: string, entryTarget: string): string | null {
  const sourcePieces = piecesOf(source);
  const entryPieces = piecesOf(entrySource);
  if (
    sourcePieces.length !== entryPieces.length ||
    wordsOf(source, sourcePieces) !== wordsOf(entrySource, entryPieces)
  ) {
    return null;
  }
  const targetPieces = piecesOf(entryTarget);
  const uses = countKeys(entryPieces);
  const found = countKeys(targetPieces);
  const swaps = new Map<string, string>();
  for (const [index, entryPiece] of entryPieces.entries()) {
    const sourcePiece = sourcePieces[index]!;
    const previous = swaps.get(entryPiece.key);
    if (previous !== undefined && previous !== sourcePiece.text) return null;
    swaps.set(entryPiece.key, sourcePiece.text);
    if (
      entryPiece.text !== sourcePiece.text &&
      (!isSwappable(entryPiece, sourcePiece) ||
        found.get(entryPiece.key) !== uses.get(entryPiece.key))
    ) {
      return null;
    }
  }
  return replacePieces(entryTarget, targetPieces, (piece) => {
    const next = swaps.get(piece.key);
    return next === undefined ? piece.text : replacementOf(piece, next);
  });
}

/**
 * The translation of a memory entry with the numbers, tags, placeholders and links of the string in
 * place of those of the entry's own source. Null when nothing had to change or when it cannot be
 * sure: the words differ, the translation does not have each changed piece as often as the entry's
 * source does, or a piece would have to become two different ones.
 *
 * go-svc and the file translation Lambda do the same in `internal/i18n/memoryadapt` (Go), whose
 * `testdata/cases.json` is the test of both: change the two together.
 */
export function adaptMemoryTranslation(input: {
  /** The string's source text. */
  source: string;
  entrySource: string;
  entryTarget: string;
}): string | null {
  const { source, entrySource, entryTarget } = input;
  if (source === entrySource || ICU_PATTERN.test(source) || ICU_PATTERN.test(entrySource)) {
    return null;
  }
  // Tags around the whole text are swapped as they are, also when only one of the two has them.
  const string = unwrap(source);
  const entry = unwrap(entrySource);
  const target = unwrap(entryTarget);
  const wrapped = JSON.stringify(entry.tags) === JSON.stringify(target.tags);
  const replaced = wrapped
    ? swapPieces(string.text, entry.text, target.text)
    : swapPieces(source, entrySource, entryTarget);
  if (replaced === null) return null;
  const adapted = wrapped
    ? string.tags.reduceRight((text, [open, close]) => open + text + close, replaced)
    : replaced;
  return adapted === entryTarget ? null : adapted;
}
