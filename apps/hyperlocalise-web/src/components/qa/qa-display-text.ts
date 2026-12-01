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
  extractInternalMarkupSpans,
  formatInternalMarkupForDisplay,
  hasInternalMarkup,
} from "@/components/content-editor/message-format/content-editor-internal-markup";
import {
  collectStandardMarkdownDelimiters,
  formatMarkdownMarkupForDisplay,
} from "@/components/content-editor/message-format/content-editor-markdown-markup";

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

/** The file name of a source path, or null when the finding is not tied to a file. */
export function qaFileName(sourcePath: string | null | undefined): string | null {
  if (!sourcePath) return null;
  return sourcePath.split("/").filter(Boolean).at(-1) ?? sourcePath;
}
