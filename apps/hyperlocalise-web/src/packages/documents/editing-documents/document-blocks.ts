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
import type { JSONContent } from "@tiptap/core";

export type DocumentBlockSignature = {
  kind: string;
  text: string;
};

export type DocumentHeading = {
  blockIndex: number;
  level: number;
  text: string;
};

/** Above this many cells, alignment falls back to matching blocks in order. */
const MAX_ALIGNMENT_CELLS = 4_000_000;
const MATCH_SCORE = 2;
const TOKEN_BONUS = 1;
/** Small enough that an empty block still matches when no block with text does. */
const EMPTY_TARGET_PENALTY = 0.5;
const LETTER_PATTERN = /\p{L}/u;
const INVARIANT_TOKEN_PATTERN = /https?:\/\/\S+|`[^`]+`|\{[^}]+\}|\d+(?:[.,]\d+)*/g;

export function documentBlockKind(type: string | undefined, attrs?: Record<string, unknown>) {
  if (type === "heading") {
    return `heading-${typeof attrs?.level === "number" ? attrs.level : 1}`;
  }
  if (type === "mdxComponent" && typeof attrs?.name === "string") {
    return `mdx-${attrs.name}`;
  }
  return type ?? "unknown";
}

const INLINE_TYPES = new Set(["text", "hardBreak", "image"]);

/**
 * The text of a node, with each paragraph of a list, table or quote on its own line, as
 * `textBetween(from, to, "\n", "\n")` gives it for the same node in the editor. The two are
 * compared to tell whether a block still reads as its source.
 */
export function jsonContentText(node: JSONContent): string {
  if (typeof node.text === "string") {
    return node.text;
  }
  if (!node.content) {
    return INLINE_TYPES.has(node.type ?? "") ? "\n" : "";
  }
  const isTextBlock = node.content.some((child) => INLINE_TYPES.has(child.type ?? ""));
  return node.content.map(jsonContentText).join(isTextBlock ? "" : "\n");
}

export function documentBlocksFromJson(doc: JSONContent): DocumentBlockSignature[] {
  return (doc.content ?? []).map((node) => ({
    kind: documentBlockKind(node.type, node.attrs),
    text: jsonContentText(node),
  }));
}

export function documentHeadings(blocks: DocumentBlockSignature[]): DocumentHeading[] {
  const headings: DocumentHeading[] = [];
  blocks.forEach((block, blockIndex) => {
    const match = /^heading-(\d)$/.exec(block.kind);
    if (match && block.text.trim()) {
      headings.push({ blockIndex, level: Number(match[1]), text: block.text.trim() });
    }
  });
  return headings;
}

function invariantTokens(text: string) {
  return new Set(text.match(INVARIANT_TOKEN_PATTERN) ?? []);
}

function pairScore(
  source: DocumentBlockSignature,
  target: DocumentBlockSignature,
  sourceTokens: Set<string>,
  targetTokens: Set<string>,
) {
  if (source.kind !== target.kind) {
    return Number.NEGATIVE_INFINITY;
  }
  let score = MATCH_SCORE;
  // The editor keeps an empty paragraph at the end, which must not take the match of a real one.
  if (source.text.trim() && !target.text.trim()) {
    score -= EMPTY_TARGET_PENALTY;
  }
  for (const token of targetTokens) {
    if (sourceTokens.has(token)) {
      score += TOKEN_BONUS;
    }
  }
  if (source.text.trim() === target.text.trim() && source.text.trim()) {
    score += TOKEN_BONUS;
  }
  return score;
}

const DIAGONAL = 1;
const UP = 2;
const LEFT = 3;

function scoreDocumentBlockAlignment(
  source: DocumentBlockSignature[],
  target: DocumentBlockSignature[],
) {
  const rows = target.length;
  const columns = source.length;
  const sourceTokens = source.map((block) => invariantTokens(block.text));
  const targetTokens = target.map((block) => invariantTokens(block.text));
  const width = columns + 1;
  const scores = new Float64Array((rows + 1) * width);
  for (let row = 1; row <= rows; row += 1) {
    for (let column = 1; column <= columns; column += 1) {
      const up = scores[(row - 1) * width + column];
      const left = scores[row * width + column - 1];
      const diagonal =
        scores[(row - 1) * width + column - 1] +
        pairScore(
          source[column - 1],
          target[row - 1],
          sourceTokens[column - 1],
          targetTokens[row - 1],
        );
      let best = up;
      if (left > best) best = left;
      if (diagonal >= best) best = diagonal;
      scores[row * width + column] = best;
    }
  }
  return { scores, sourceTokens, targetTokens, width, rows, columns };
}

function alignmentMove(
  source: DocumentBlockSignature[],
  target: DocumentBlockSignature[],
  sourceTokens: Set<string>[],
  targetTokens: Set<string>[],
  scores: Float64Array,
  width: number,
  row: number,
  column: number,
) {
  const up = scores[(row - 1) * width + column];
  const left = scores[row * width + column - 1];
  const diagonal =
    scores[(row - 1) * width + column - 1] +
    pairScore(source[column - 1], target[row - 1], sourceTokens[column - 1], targetTokens[row - 1]);
  let best = up;
  let move = UP;
  if (left > best) {
    best = left;
    move = LEFT;
  }
  if (diagonal >= best) move = DIAGONAL;
  return move;
}

/**
 * Maps each target block to the source block it translates, or `null`.
 * Translations keep the source structure, so blocks are aligned by kind in
 * order, with shared numbers, URLs, code, and placeholders breaking ties.
 */
export function alignDocumentBlocks(
  source: DocumentBlockSignature[],
  target: DocumentBlockSignature[],
): (number | null)[] {
  const rows = target.length;
  const columns = source.length;
  if (rows === 0) {
    return [];
  }
  if (columns === 0) {
    return target.map(() => null);
  }
  if (rows * columns > MAX_ALIGNMENT_CELLS) {
    return target.map((block, index) => (source[index]?.kind === block.kind ? index : null));
  }

  const matrix = scoreDocumentBlockAlignment(source, target);
  const moves = new Uint8Array((rows + 1) * matrix.width);
  for (let row = 1; row <= rows; row += 1) {
    moves[row * matrix.width] = UP;
  }
  for (let column = 1; column <= columns; column += 1) {
    moves[column] = LEFT;
  }
  for (let row = 1; row <= rows; row += 1) {
    for (let column = 1; column <= columns; column += 1) {
      moves[row * matrix.width + column] = alignmentMove(
        source,
        target,
        matrix.sourceTokens,
        matrix.targetTokens,
        matrix.scores,
        matrix.width,
        row,
        column,
      );
    }
  }

  const alignment: (number | null)[] = target.map(() => null);
  let row = rows;
  let column = columns;
  while (row > 0 && column > 0) {
    const move = moves[row * matrix.width + column];
    if (move === DIAGONAL) {
      alignment[row - 1] = column - 1;
      row -= 1;
      column -= 1;
    } else if (move === UP) {
      row -= 1;
    } else {
      column -= 1;
    }
  }
  return alignment;
}

/**
 * Source block for `targetIndex` when every best alignment pairs them.
 * An extra target block of the same kind can tie with leaving it unmatched;
 * that block has no reliable source.
 */
export function reliableDocumentBlockSource(
  source: DocumentBlockSignature[],
  target: DocumentBlockSignature[],
  targetIndex: number,
): number | null {
  if (targetIndex < 0 || targetIndex >= target.length || source.length === 0) {
    return null;
  }
  if (source.length * target.length > MAX_ALIGNMENT_CELLS) {
    return source[targetIndex]?.kind === target[targetIndex].kind ? targetIndex : null;
  }

  const { scores, sourceTokens, targetTokens, width, rows, columns } = scoreDocumentBlockAlignment(
    source,
    target,
  );
  const reachable = new Uint8Array(scores.length);
  reachable[rows * width + columns] = 1;
  for (let row = rows; row >= 0; row -= 1) {
    for (let column = columns; column >= 0; column -= 1) {
      const index = row * width + column;
      if (!reachable[index]) continue;
      const score = scores[index];
      if (row > 0 && scores[(row - 1) * width + column] === score) {
        reachable[(row - 1) * width + column] = 1;
      }
      if (column > 0 && scores[row * width + column - 1] === score) {
        reachable[row * width + column - 1] = 1;
      }
      if (row > 0 && column > 0) {
        const diagonal =
          scores[(row - 1) * width + column - 1] +
          pairScore(
            source[column - 1],
            target[row - 1],
            sourceTokens[column - 1],
            targetTokens[row - 1],
          );
        if (diagonal === score) reachable[(row - 1) * width + column - 1] = 1;
      }
    }
  }

  const row = targetIndex + 1;
  const sources = new Set<number>();
  let unmatched = false;
  for (let column = 0; column <= columns; column += 1) {
    const index = row * width + column;
    if (!reachable[index]) continue;
    const score = scores[index];
    if (scores[(row - 1) * width + column] === score && reachable[(row - 1) * width + column]) {
      unmatched = true;
    }
    if (column === 0) continue;
    const diagonal =
      scores[(row - 1) * width + column - 1] +
      pairScore(
        source[column - 1],
        target[row - 1],
        sourceTokens[column - 1],
        targetTokens[row - 1],
      );
    if (diagonal === score && reachable[(row - 1) * width + column - 1]) {
      sources.add(column - 1);
    }
  }
  if (unmatched || sources.size !== 1) return null;
  for (const sourceIndex of sources) return sourceIndex;
  return null;
}

/** A block still reads as its source when it is unchanged and has words to translate. */
export function isUntranslatedBlock(
  target: DocumentBlockSignature,
  source: DocumentBlockSignature | undefined,
) {
  if (!source) {
    return false;
  }
  const text = target.text.trim();
  return text.length > 0 && LETTER_PATTERN.test(text) && text === source.text.trim();
}
