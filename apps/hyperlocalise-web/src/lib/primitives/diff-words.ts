/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

export type WordDiffPart = { kind: "same" | "added" | "removed"; text: string };

/** Above this many token pairs the texts are shown as one removal and one addition. */
const MAX_DIFF_CELLS = 250_000;

const TOKEN_PATTERN = /\s+|[^\s]+/g;

const HIDDEN_START = String.fromCharCode(0x1e);
const HIDDEN_END = String.fromCharCode(0x1f);

/**
 * Placeholders such as `{name}`, tags such as `</b>`, and the control characters that stand for
 * hidden formatting. Each is one token, so a change never cuts one in two.
 */
const WHOLE_PATTERN = new RegExp(
  String.raw`(\{\{[^{}]*\}\}|\{[\w.-]+\}|</?[a-z][^<>]*>|${HIDDEN_START}[^${HIDDEN_END}]*${HIDDEN_END})`,
  "i",
);

/**
 * With a language, words come from its own rules, so Japanese or Thai text, which has no spaces, is
 * compared word by word too, and a comma is not part of the word before it.
 */
function tokenize(text: string, locale?: string): string[] {
  return text
    .split(WHOLE_PATTERN)
    .flatMap((piece, index) => (index % 2 === 1 ? [piece] : tokenizeWords(piece, locale)));
}

function tokenizeWords(text: string, locale?: string): string[] {
  if (locale) {
    try {
      const segmenter = new Intl.Segmenter(locale, { granularity: "word" });
      return Array.from(segmenter.segment(text), (part) => part.segment);
    } catch {
      // Not a language tag the browser knows, such as a project's custom code.
    }
  }
  return text.match(TOKEN_PATTERN) ?? [];
}

function pushPart(parts: WordDiffPart[], kind: WordDiffPart["kind"], text: string) {
  const last = parts.at(-1);
  if (last?.kind === kind) {
    last.text += text;
  } else {
    parts.push({ kind, text });
  }
}

/**
 * Joins changes that only a space separates, so a rewritten phrase reads as one removal and one
 * addition instead of alternating word by word.
 */
function joinAcrossSpaces(parts: readonly WordDiffPart[]): WordDiffPart[] {
  const joined: WordDiffPart[] = [];
  let removed = "";
  let added = "";
  const flush = () => {
    if (removed) joined.push({ kind: "removed", text: removed });
    if (added) joined.push({ kind: "added", text: added });
    removed = "";
    added = "";
  };
  for (const [index, part] of parts.entries()) {
    const next = parts[index + 1];
    if (part.kind === "removed") {
      removed += part.text;
    } else if (part.kind === "added") {
      added += part.text;
    } else if (removed && added && next && !part.text.trim()) {
      removed += part.text;
      added += part.text;
    } else {
      flush();
      joined.push({ ...part });
    }
  }
  flush();
  return joined;
}

/** Word-level diff from `before` to `after`, keeping whitespace as its own tokens. */
export function diffWords(before: string, after: string, locale?: string): WordDiffPart[] {
  if (before === after) return before ? [{ kind: "same", text: before }] : [];
  const left = tokenize(before, locale);
  const right = tokenize(after, locale);
  if (left.length * right.length > MAX_DIFF_CELLS) {
    const parts: WordDiffPart[] = [];
    if (before) parts.push({ kind: "removed", text: before });
    if (after) parts.push({ kind: "added", text: after });
    return parts;
  }

  const columns = right.length + 1;
  const lengths = new Uint32Array((left.length + 1) * columns);
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      lengths[i * columns + j] =
        left[i] === right[j]
          ? lengths[(i + 1) * columns + j + 1] + 1
          : Math.max(lengths[(i + 1) * columns + j], lengths[i * columns + j + 1]);
    }
  }

  const parts: WordDiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      pushPart(parts, "same", left[i]);
      i++;
      j++;
    } else if (lengths[(i + 1) * columns + j] >= lengths[i * columns + j + 1]) {
      pushPart(parts, "removed", left[i]);
      i++;
    } else {
      pushPart(parts, "added", right[j]);
      j++;
    }
  }
  for (; i < left.length; i++) pushPart(parts, "removed", left[i]);
  for (; j < right.length; j++) pushPart(parts, "added", right[j]);
  return joinAcrossSpaces(parts);
}
