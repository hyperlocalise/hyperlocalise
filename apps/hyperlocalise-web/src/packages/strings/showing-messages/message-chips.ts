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
import type { MessageChipKind } from "@/components/ui/message-chip";
import type { MessageFormat } from "@/lib/i18n/message-format";

import {
  analyzeCatMessageFormat,
  contentEditorMessageTokenSignature,
  type ContentEditorMessageToken,
} from "./message-format";

export interface MessageTextChip {
  kind: MessageChipKind;
  start: number;
  end: number;
  /** The text to show. */
  label: string;
  /** The text as it is saved. */
  literal: string;
  /** The same in the source and in its translation. */
  signature: string;
  /** Hidden formatting: `label` is short for `literal`. */
  markup: boolean;
}

export interface MessageChipOptions {
  messageFormat?: MessageFormat | null;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: readonly string[] | null;
}

export interface MessageChips {
  /** The message the positions refer to. */
  text: string;
  /** What to draw, in order and without overlaps: a plural block is one chip. */
  chips: MessageTextChip[];
  /** Every placeholder and tag, also the ones inside a plural block. */
  all: MessageTextChip[];
  /** Where the message syntax is broken. */
  parseError?: { start: number; end: number };
}

/** `<b>`, `</b>`, `<br/>` and `<a href="…">`. A comparison such as "a < b" is not a tag. */
const TAG_PATTERN =
  /<(\/?)([a-z][\w:.-]*)((?:\s+[\w:@.-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))*)\s*(\/?)>/gi;

/** `{name}` and `{price, number}`, for text whose message syntax is broken or cut in two. */
const VARIABLE_PATTERN = /(?<!\{)\{\s*([\w.-]+)\s*(?:,\s*(number|date|time)\b[^{}]*)?\}(?!\})/g;

/** Hidden formatting that translators place themselves. Markdown and Office marks are not. */
const PLACED_MARKUP_LABEL = /^(?:HT|LQ)#/;

/** Where a mark for hidden formatting starts. */
const HIDDEN_START = String.fromCharCode(0x1e);

const EMPTY: readonly MessageTextChip[] = [];

function mayHaveChips(message: string, options: MessageChipOptions) {
  return (
    ["{", "<", HIDDEN_START].some((mark) => message.includes(mark)) ||
    Boolean(options.placeholderPatterns?.length)
  );
}

function chipsFromTag(token: ContentEditorMessageToken): MessageTextChip[] {
  const openLength = token.literal.indexOf(">") + 1;
  const closeAt = token.literal.lastIndexOf("</");
  const chip = (from: number, to: number, signature: string): MessageTextChip => ({
    kind: "tag",
    start: token.start + from,
    end: token.start + to,
    label: token.literal.slice(from, to),
    literal: token.literal.slice(from, to),
    signature,
    markup: false,
  });
  if (openLength === 0 || closeAt < openLength) {
    return [chip(0, token.literal.length, `tag:${token.name}`)];
  }
  return [
    chip(0, openLength, `tag-open:${token.name}`),
    chip(closeAt, token.literal.length, `tag-close:${token.name}`),
  ];
}

function chipsFromToken(token: ContentEditorMessageToken): MessageTextChip[] {
  if (token.kind === "pound") {
    return [];
  }
  if (token.kind === "tag") {
    return chipsFromTag(token);
  }
  const markup = token.kind === "markup";
  return [
    {
      kind: token.kind === "icu" ? "form" : markup ? "tag" : "variable",
      start: token.start,
      end: token.end,
      label: markup ? (token.displayLabel ?? token.name) : token.literal,
      literal: token.literal,
      signature: contentEditorMessageTokenSignature(token),
      markup,
    },
  ];
}

function overlaps(first: MessageTextChip, second: MessageTextChip) {
  return first.start < second.end && second.start < first.end;
}

function chipsFromPattern(
  text: string,
  pattern: RegExp,
  kind: MessageChipKind,
  signature: (match: RegExpMatchArray) => string,
): MessageTextChip[] {
  return Array.from(text.matchAll(pattern), (match) => ({
    kind,
    start: match.index,
    end: match.index + match[0].length,
    label: match[0],
    literal: match[0],
    signature: signature(match),
    markup: false,
  }));
}

/** The placeholders and tags of a message, also when its syntax is broken. */
export function messageChips(message: string, options: MessageChipOptions = {}): MessageChips {
  if (!mayHaveChips(message, options)) {
    return { text: message, chips: [], all: [] };
  }
  const analysis = analyzeCatMessageFormat(message, options);
  const text = analysis.message;
  const parsed = analysis.tokens.flatMap(chipsFromToken);
  // The parser leaves out tags without content and tags with attributes, and stops at a mistake.
  const written = [
    ...chipsFromPattern(text, TAG_PATTERN, "tag", ([, closing, name, , selfClosing]) =>
      closing ? `tag-close:${name}` : selfClosing ? `tag:${name}` : `tag-open:${name}`,
    ),
    ...(analysis.parseError
      ? chipsFromPattern(
          text,
          VARIABLE_PATTERN,
          "variable",
          ([, name, type]) => `${type ?? "argument"}:${name}`,
        )
      : EMPTY),
  ].filter((chip) => !parsed.some((other) => other.kind !== "form" && overlaps(chip, other)));

  const all = [...parsed, ...written].toSorted(
    (first, second) => first.start - second.start || second.end - first.end,
  );
  const chips = all.reduce<MessageTextChip[]>((drawn, chip) => {
    const previous = drawn.at(-1);
    if (!previous || chip.start >= previous.end) {
      drawn.push(chip);
    }
    return drawn;
  }, []);
  return { text, chips, all, parseError: analysis.parseError };
}

/**
 * The chips of a message that its other side doesn't have: missing from the translation, or not in
 * the source. When a chip appears more often here than there, the last ones count.
 */
export function unmatchedChips(message: MessageChips, other: MessageChips): Set<MessageTextChip> {
  const unmatched = new Set<MessageTextChip>();
  // One side can hold tags as written and the other as hidden formatting. Those can't be compared.
  const comparesTags = hasPlacedMarkup(message) === hasPlacedMarkup(other) || !hasTags(other);
  const available = Map.groupBy(other.all, (chip) => chip.signature);
  const used = new Map<string, number>();
  for (const chip of message.chips) {
    const isTag = chip.kind === "tag" || chip.literal.startsWith("{{");
    if (isTag && !(comparesTags && isPlaced(chip))) {
      continue;
    }
    const count = (used.get(chip.signature) ?? 0) + 1;
    used.set(chip.signature, count);
    if (count > (available.get(chip.signature)?.length ?? 0)) {
      unmatched.add(chip);
    }
  }
  return unmatched;
}

function isPlaced(chip: MessageTextChip) {
  return !chip.markup || PLACED_MARKUP_LABEL.test(chip.label);
}

function hasPlacedMarkup(message: MessageChips) {
  return message.all.some((chip) => chip.markup && isPlaced(chip));
}

function hasTags(message: MessageChips) {
  return message.all.some((chip) => chip.kind === "tag" || chip.literal.startsWith("{{"));
}

/** The message as pieces of plain text and chips, in order. */
export function splitMessage(
  text: string,
  chips: readonly MessageTextChip[],
): { key: string; start: number; text: string; chip?: MessageTextChip }[] {
  const pieces: { key: string; start: number; text: string; chip?: MessageTextChip }[] = [];
  let cursor = 0;
  for (const chip of chips) {
    if (cursor < chip.start) {
      pieces.push({ key: `text-${cursor}`, start: cursor, text: text.slice(cursor, chip.start) });
    }
    pieces.push({ key: `chip-${chip.start}`, start: chip.start, text: chip.label, chip });
    cursor = chip.end;
  }
  if (cursor < text.length) {
    pieces.push({ key: `text-${cursor}`, start: cursor, text: text.slice(cursor) });
  }
  return pieces;
}
