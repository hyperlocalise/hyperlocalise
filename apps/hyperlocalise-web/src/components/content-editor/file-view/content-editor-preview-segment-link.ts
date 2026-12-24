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

/** A row the preview can point to, with the texts it may be shown as. */
export type PreviewSegmentCandidate = {
  id: string;
  /** The saved translation first, then the source: the preview shows one of them. */
  texts: readonly string[];
};

/** A block the reader clicked: its text, and where in it they clicked, when known. */
export type PreviewBlockClick = {
  text: string;
  caretOffset: number | null;
  /**
   * How many blocks with the same text come before this one in the document, so a repeated
   * paragraph opens its own row, not the first with that text. Taken as 0 when left out.
   */
  occurrence?: number;
};

type Word = { value: string; start: number; end: number };

/**
 * Inline markup: hidden placeholder tokens and tags. Formatting may split a word
 * (`inter<b>national</b>`), so it is dropped without a gap; a line break shows as one.
 */
const RS = String.fromCharCode(0x1e);
const US = String.fromCharCode(0x1f);
const INLINE_MARKUP_PATTERN = new RegExp(`${RS}[^${US}]*${US}|<(?!br\\b)[^>]*>`, "gi");
/** Line breaks, ICU or brace placeholders and Markdown link targets: each stands between words. */
const SEPARATING_MARKUP_PATTERN = /<br\b[^>]*>|\{[^{}]*\}|\]\([^)]*\)/gi;
const WORD_PATTERN = /[\p{L}\p{N}]+/gu;

function words(text: string): Word[] {
  return Array.from(text.matchAll(WORD_PATTERN), (match) => ({
    value: match[0].toLocaleLowerCase(),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/**
 * The words a row's text may show as: with inline markup dropped, and, for a hidden token or
 * tag that turns out to stand for a break, with it as a space.
 */
function segmentWordVariants(text: string): string[][] {
  const separated = text.replace(SEPARATING_MARKUP_PATTERN, " ");
  const joined = words(separated.replace(INLINE_MARKUP_PATTERN, "")).map((word) => word.value);
  const spaced = words(separated.replace(INLINE_MARKUP_PATTERN, " ")).map((word) => word.value);
  return joined.join(" ") === spaced.join(" ") ? [joined] : [joined, spaced];
}

/** Where `needle` first appears as a run of whole words in `haystack`, or -1. */
function indexOfRun(haystack: readonly string[], needle: readonly string[]) {
  if (needle.length === 0 || needle.length > haystack.length) {
    return -1;
  }
  for (let start = 0; start + needle.length <= haystack.length; start++) {
    if (needle.every((value, offset) => haystack[start + offset] === value)) {
      return start;
    }
  }
  return -1;
}

type Match = { id: string; start: number; end: number; length: number };

/**
 * Finds the row a clicked block of the preview shows. A block holds one or more rows (a
 * paragraph of sentences), or is part of one (paragraphs joined into one row). The words
 * have to match in order; tags, placeholders and punctuation are ignored. When the block
 * holds several rows, the one under the caret wins, then the longest.
 */
export function findPreviewSegment(
  click: PreviewBlockClick,
  candidates: readonly PreviewSegmentCandidate[],
): string | null {
  const blockWords = words(click.text);
  if (blockWords.length === 0) {
    return null;
  }
  const blockValues = blockWords.map((word) => word.value);

  const matches: Match[] = [];
  for (const candidate of candidates) {
    const match = matchCandidate(candidate, blockWords, blockValues, click.text.length);
    if (match) {
      matches.push(match);
    }
  }
  if (matches.length === 0) {
    return null;
  }

  const caret = click.caretOffset;
  const underCaret =
    caret === null ? [] : matches.filter((match) => caret >= match.start && caret <= match.end);
  const pool = underCaret.length > 0 ? underCaret : matches;
  const best = pool.reduce((winner, match) => (match.length > winner.length ? match : winner));
  // Rows that show the same text match alike; the block's place among its copies picks one.
  const tied = pool.filter(
    (match) => match.start === best.start && match.end === best.end && match.length === best.length,
  );
  return tied[Math.min(click.occurrence ?? 0, tied.length - 1)]!.id;
}

function matchCandidate(
  candidate: PreviewSegmentCandidate,
  blockWords: readonly Word[],
  blockValues: readonly string[],
  blockLength: number,
): Match | null {
  for (const text of candidate.texts) {
    for (const values of segmentWordVariants(text)) {
      const start = indexOfRun(blockValues, values);
      if (start >= 0) {
        return {
          id: candidate.id,
          start: blockWords[start]!.start,
          end: blockWords[start + values.length - 1]!.end,
          length: values.length,
        };
      }
      if (indexOfRun(values, blockValues) >= 0) {
        // The block is part of a longer row.
        return { id: candidate.id, start: 0, end: blockLength, length: 0 };
      }
    }
  }
  return null;
}

/** Elements that hold a paragraph's worth of text in a rendered document. */
const PREVIEW_BLOCK_SELECTOR = [
  "p",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "td",
  "th",
  "dt",
  "dd",
  "blockquote",
  "figcaption",
  "caption",
  "summary",
  "pre",
  "button",
  "label",
  "div",
].join(",");

/** Reads the block under a click in a rendered document, with the caret's offset in it. */
export function readPreviewBlockClick(event: MouseEvent): PreviewBlockClick | null {
  const target = event.target;
  if (!target || typeof (target as Element).closest !== "function") {
    return null;
  }
  const block = (target as Element).closest(PREVIEW_BLOCK_SELECTOR);
  if (!block) {
    return null;
  }
  const text = block.textContent ?? "";
  const doc = block.ownerDocument;
  let caretOffset: number | null = null;
  const caret = doc.caretRangeFromPoint?.(event.clientX, event.clientY);
  if (caret && block.contains(caret.startContainer)) {
    const before = doc.createRange();
    before.setStart(block, 0);
    before.setEnd(caret.startContainer, caret.startOffset);
    caretOffset = before.toString().length;
  }
  return { text, caretOffset, occurrence: previousCopies(block, text) };
}

/**
 * How many blocks before this one hold the same text. Only the innermost block of each copy
 * counts, so a wrapper with the same text is not a copy of its own.
 */
function previousCopies(block: Element, text: string) {
  const wanted = text.trim();
  let count = 0;
  for (const other of block.ownerDocument.querySelectorAll(PREVIEW_BLOCK_SELECTOR)) {
    if (other === block) {
      break;
    }
    if (
      other.contains(block) ||
      (other.textContent ?? "").trim() !== wanted ||
      Array.from(other.querySelectorAll(PREVIEW_BLOCK_SELECTOR)).some(
        (inner) => (inner.textContent ?? "").trim() === wanted,
      )
    ) {
      continue;
    }
    count += 1;
  }
  return count;
}

/** The innermost blocks of a rendered document that hold text, in reading order. */
export function previewTextBlocks(root: ParentNode): Element[] {
  return Array.from(root.querySelectorAll(PREVIEW_BLOCK_SELECTOR)).filter(
    (block) =>
      block.querySelector(PREVIEW_BLOCK_SELECTOR) === null &&
      (block.textContent ?? "").trim() !== "",
  );
}

/**
 * The other way round from {@link findPreviewSegment}: which block shows each of these rows, as an
 * index into `blockTexts`. A row is left out when its block cannot be told for certain, for example
 * after its text was edited: no answer is better than pointing at the wrong paragraph.
 */
export function findSegmentBlocks(
  segmentIds: readonly string[],
  candidates: readonly PreviewSegmentCandidate[],
  blockTexts: readonly string[],
): Map<string, number> {
  const blocks = blockTexts.map((text) => words(text).map((word) => word.value));
  const blockKeys = blocks.map((values) => values.join(" "));
  const found = new Map<string, number>();
  for (const segmentId of segmentIds) {
    const position = candidates.findIndex((candidate) => candidate.id === segmentId);
    const candidate = candidates[position];
    if (!candidate) continue;
    // Rows with the same text show in the order of the list.
    const rank = candidates
      .slice(0, position)
      .filter((other) => other.texts[0] === candidate.texts[0]).length;
    const index = candidate.texts
      .flatMap(segmentWordVariants)
      .map((values) => blockOfWords(values, rank, blocks, blockKeys))
      .find((block) => block !== undefined);
    if (index !== undefined) found.set(segmentId, index);
  }
  return found;
}

function blockOfWords(
  values: readonly string[],
  rank: number,
  blocks: readonly (readonly string[])[],
  blockKeys: readonly string[],
): number | undefined {
  if (values.length === 0) return undefined;
  const key = values.join(" ");
  const exact = blockKeys.flatMap((blockKey, index) => (blockKey === key ? [index] : []));
  if (exact.length > 0) return exact[rank];
  // A sentence of a longer paragraph counts only when a single block holds it.
  const holding = blocks.flatMap((block, index) => (indexOfRun(block, values) >= 0 ? [index] : []));
  return holding.length === 1 ? holding[0] : undefined;
}
