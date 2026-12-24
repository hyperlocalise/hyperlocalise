"use client";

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
import {
  analyzeCatMessageFormat,
  compareCatMessageFormats,
  type ContentEditorMessageParityIssue,
} from "@/components/content-editor/message-format/content-editor-message-format";

import { countKeys, ICU_PATTERN, piecesOf, tagName, type Piece } from "./adapt-memory-translation";

export type MemoryPlaceholderToken = { kind: "placeholder" | "tag" | "markup"; text: string };

export type MemoryPlaceholderComparison = {
  /** Tokens of the source that the translation has too, in the order of the source. */
  matching: MemoryPlaceholderToken[];
  missing: MemoryPlaceholderToken[];
  extra: MemoryPlaceholderToken[];
  /** For a message with plural or select branches, whose braces are syntax, what is wrong with it. */
  messageIssues: ContentEditorMessageParityIssue[];
};

type TokenPiece = Piece & { kind: MemoryPlaceholderToken["kind"] };

/**
 * The placeholders and tags of a text. Tags are the same when their names are, because an attribute
 * such as a link's address can differ by language.
 */
function tokensOf(text: string): TokenPiece[] {
  return piecesOf(text)
    .filter((piece): piece is TokenPiece => piece.kind !== "link" && piece.kind !== "number")
    .map((piece) => ({
      ...piece,
      key:
        piece.kind === "tag"
          ? `tag:${piece.text.startsWith("</") ? "/" : ""}${tagName(piece.text)}`
          : `${piece.kind}:${piece.text.replaceAll(/\s+/g, "")}`,
    }));
}

/** Splits tokens into those that `others` has too, counting repeats, and the rest. */
function partition(tokens: TokenPiece[], others: TokenPiece[]) {
  const left = countKeys(others);
  const shared: MemoryPlaceholderToken[] = [];
  const rest: MemoryPlaceholderToken[] = [];
  for (const { key, kind, text } of tokens) {
    const count = left.get(key) ?? 0;
    left.set(key, count - 1);
    (count > 0 ? shared : rest).push({ kind, text });
  }
  return { shared, rest };
}

/** Compares the placeholders and inline tags of a memory entry's source and translation. */
export function compareMemoryPlaceholders(
  source: string,
  target: string,
): MemoryPlaceholderComparison {
  if (ICU_PATTERN.test(source) || ICU_PATTERN.test(target)) {
    return {
      matching: [],
      missing: [],
      extra: [],
      messageIssues: compareCatMessageFormats(
        analyzeCatMessageFormat(source),
        analyzeCatMessageFormat(target),
      ),
    };
  }
  const sourceTokens = tokensOf(source);
  const targetTokens = tokensOf(target);
  const { shared: matching, rest: missing } = partition(sourceTokens, targetTokens);
  return {
    matching,
    missing,
    extra: partition(targetTokens, sourceTokens).rest,
    messageIssues: [],
  };
}
