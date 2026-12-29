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
import { countRunes } from "@/lib/qa/count-runes";
import { lastCharactersStart } from "@/packages/strings/describing-strings/translation-length";
import {
  extractInternalMarkupSpans,
  formatInternalMarkupForDisplay,
  hasInternalMarkup,
} from "@/packages/strings/showing-messages/internal-markup";
import {
  collectStandardMarkdownDelimiters,
  formatMarkdownMarkupForDisplay,
} from "@/packages/strings/showing-messages/markdown-markup";

type Literal = { start: number; end: number; literal: string };

/** Inline code spans (`` `x` ``, ``` `` x `` ```), which the Go parser protects as one token each. */
function collectCodeSpans(segment: string): Literal[] {
  const spans: Literal[] = [];
  let idx = 0;
  while (idx < segment.length) {
    if (segment[idx] !== "`") {
      idx += 1;
      continue;
    }
    let run = 0;
    while (segment[idx + run] === "`") run += 1;
    const fence = "`".repeat(run);
    const close = segment.indexOf(fence, idx + run);
    if (close < 0) {
      idx += run;
      continue;
    }
    const end = close + run;
    spans.push({ start: idx, end, literal: segment.slice(idx, end) });
    idx = end;
  }
  return spans;
}

/** Markdown literals in the order the Go parser numbers its tokens: code spans and link syntax. */
function collectMarkdownLiterals(segment: string): Literal[] {
  const code = collectCodeSpans(segment);
  const insideCode = (at: number) => code.some((span) => at >= span.start && at < span.end);
  const links = collectStandardMarkdownDelimiters(segment).filter((d) => !insideCode(d.start));
  return [...code, ...links].sort((a, b) => a.start - b.start);
}

function expandMarkdownTokens(text: string, companion: string): string {
  const tokens = extractInternalMarkupSpans(text).filter((span) => span.family === "MD");
  const literals = collectMarkdownLiterals(companion);
  if (tokens.length === 0 || literals.length !== tokens.length) {
    return formatMarkdownMarkupForDisplay(text, companion);
  }
  let expanded = text;
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const token = tokens[index]!;
    expanded = `${expanded.slice(0, token.start)}${literals[index]!.literal}${expanded.slice(token.end)}`;
  }
  return expanded;
}

/**
 * Text a reviewer reads in the QA list. Internal placeholder tokens become the code or link
 * they stand for when the other side still has it, and a short label like `MD#0` otherwise.
 * Text without tokens is returned unchanged, so whitespace findings stay visible.
 */
export function qaDisplayText(text: string, companion: string): string {
  if (!hasInternalMarkup(text)) return text;
  const expanded = expandMarkdownTokens(text, companion);
  return hasInternalMarkup(expanded) ? formatInternalMarkupForDisplay(expanded) : expanded;
}

/** About two lines beside the source, so that the marked letters are among the three that show. */
const OVER_LIMIT_CHARS = 160;
const OVER_LIMIT_LEAD = 60;

/** A long translation cut to where it goes over its character limit. */
export function qaOverLimitExcerpt(text: string, overLimit: number): string {
  if (text.length <= OVER_LIMIT_CHARS) return text;
  const lead = lastCharactersStart(text, overLimit) - OVER_LIMIT_LEAD;
  if (lead <= 0) return text;
  // Start on a word where the script has spaces.
  const space = text.indexOf(" ", lead);
  const start =
    space >= 0 && space < lead + OVER_LIMIT_LEAD
      ? space + 1
      : lastCharactersStart(text, countRunes(text.slice(lead)));
  return `…${text.slice(start)}`;
}

const EXCERPT_CHARS = 420;
const EXCERPT_LINES = 8;
const EXCERPT_LEAD = 120;

/** A long text cut to the part around the first word a check named, so the problem still shows. */
export function qaExcerpt(text: string, tokens: readonly string[]): string {
  if (text.length <= EXCERPT_CHARS && text.split("\n").length <= EXCERPT_LINES) return text;
  const found = tokens.filter(Boolean).map((token) => text.indexOf(token));
  const first = Math.min(...found.filter((index) => index >= 0), Number.POSITIVE_INFINITY);
  let start =
    Number.isFinite(first) && first > EXCERPT_CHARS - EXCERPT_LEAD ? first - EXCERPT_LEAD : 0;
  // Start on a word where the script has spaces.
  const space = start > 0 ? text.indexOf(" ", start) : -1;
  if (space >= 0 && space < first) start = space + 1;
  let end = Math.min(text.length, start + EXCERPT_CHARS);
  const lines = text.slice(start, end).split("\n");
  if (lines.length > EXCERPT_LINES) end = start + lines.slice(0, EXCERPT_LINES).join("\n").length;
  const cut = end < text.length ? text.lastIndexOf(" ", end) : -1;
  if (cut > end - 40 && cut > start) end = cut;
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}
