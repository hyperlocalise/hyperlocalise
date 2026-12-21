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
};

type Word = { value: string; start: number; end: number };

/** Hidden placeholder tokens, tags, ICU or brace placeholders and Markdown link targets. */
const RS = String.fromCharCode(0x1e);
const US = String.fromCharCode(0x1f);
const MARKUP_PATTERN = new RegExp(`${RS}[^${US}]*${US}|<[^>]*>|\\{[^{}]*\\}|\\]\\([^)]*\\)`, "g");
const WORD_PATTERN = /[\p{L}\p{N}]+/gu;

function words(text: string): Word[] {
  return Array.from(text.matchAll(WORD_PATTERN), (match) => ({
    value: match[0].toLocaleLowerCase(),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function segmentWords(text: string): string[] {
  return words(text.replace(MARKUP_PATTERN, " ")).map((word) => word.value);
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
    for (const text of candidate.texts) {
      const values = segmentWords(text);
      const start = indexOfRun(blockValues, values);
      if (start >= 0) {
        matches.push({
          id: candidate.id,
          start: blockWords[start]!.start,
          end: blockWords[start + values.length - 1]!.end,
          length: values.length,
        });
        break;
      }
      if (indexOfRun(values, blockValues) >= 0) {
        // The block is part of a longer row.
        matches.push({ id: candidate.id, start: 0, end: click.text.length, length: 0 });
        break;
      }
    }
  }
  if (matches.length === 0) {
    return null;
  }

  const caret = click.caretOffset;
  const underCaret =
    caret === null ? [] : matches.filter((match) => caret >= match.start && caret <= match.end);
  const pool = underCaret.length > 0 ? underCaret : matches;
  return pool.reduce((best, match) => (match.length > best.length ? match : best)).id;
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
  return { text, caretOffset };
}
