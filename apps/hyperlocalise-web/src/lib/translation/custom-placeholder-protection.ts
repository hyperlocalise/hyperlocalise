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
  compilePlaceholderPatterns,
  extractCustomPlaceholderSpans,
} from "@/lib/i18n/placeholder-patterns";

/**
 * Keeps a file's custom placeholders (text its custom placeholder patterns match, such as
 * `⟦AMOUNT1⟧`) intact through translation jobs. The tokens stay as plain text in the segment, so
 * import and export carry them unchanged; jobs tell the model to copy them, and reject answers
 * and reused translations (memory, earlier work) that drop, change or add one.
 */

/** Most distinct tokens listed in a job's instructions; the rule still covers the rest. */
export const MAX_LISTED_CUSTOM_PLACEHOLDERS = 40;

export type CustomPlaceholderMismatch = {
  missing: string[];
  extra: string[];
};

function hasPatterns(patterns: readonly string[] | null | undefined): boolean {
  return compilePlaceholderPatterns(patterns).length > 0;
}

// Ingest sentinels for markup the file writer restores (\x1eHL<family>PH_<hex>_<n>\x1f). They are
// removed first, as QA does, so a broad pattern cannot match inside one.
const INTERNAL_MARKUP_PATTERN = new RegExp(
  `${String.fromCharCode(0x1e)}HL(?:MD|HT|LQ|UE|OX|JN)PH_[A-Za-z0-9]+_\\d+${String.fromCharCode(0x1f)}`,
  "gu",
);

const OFFICE_MARKUP_PATTERN = new RegExp(
  `${String.fromCharCode(0x1e)}HLOXPH_[A-F0-9]+_\\d+${String.fromCharCode(0x1f)}`,
  "gu",
);

function customPlaceholderLiterals(
  text: string,
  patterns: readonly string[] | null | undefined,
): string[] {
  return extractCustomPlaceholderSpans(text.replace(INTERNAL_MARKUP_PATTERN, ""), patterns).map(
    (span) => span.literal,
  );
}

function multisetDifference(left: readonly string[], right: readonly string[]): string[] {
  const remaining = new Map<string, number>();
  for (const value of right) {
    remaining.set(value, (remaining.get(value) ?? 0) + 1);
  }
  const out: string[] = [];
  for (const value of left) {
    const count = remaining.get(value) ?? 0;
    if (count > 0) {
      remaining.set(value, count - 1);
    } else {
      out.push(value);
    }
  }
  return out;
}

/**
 * The custom placeholders the target drops or adds compared with the source, or `null` when they
 * match (same tokens, same counts; order may change to suit the target language).
 */
export function findCustomPlaceholderMismatch(
  sourceText: string,
  targetText: string,
  patterns: readonly string[] | null | undefined,
): CustomPlaceholderMismatch | null {
  if (!hasPatterns(patterns)) {
    return null;
  }
  const expected = customPlaceholderLiterals(sourceText, patterns);
  const actual = customPlaceholderLiterals(targetText, patterns);
  if (expected.length === 0 && actual.length === 0) {
    return null;
  }
  const missing = multisetDifference(expected, actual);
  const extra = multisetDifference(actual, expected);
  return missing.length === 0 && extra.length === 0 ? null : { missing, extra };
}

/**
 * {@link findCustomPlaceholderMismatch} for a job's result, except that an approved translation
 * kept unchanged passes: jobs never overwrite approved text, and QA flags its placeholders.
 */
export function findJobCustomPlaceholderMismatch(input: {
  sourceText: string;
  translatedText: string;
  patterns: readonly string[] | null | undefined;
  approvedText?: string | null;
  /** Also compare the tokens that stand for formatting and objects in Word and PowerPoint text. */
  officeMarkup?: boolean;
}): CustomPlaceholderMismatch | null {
  if (input.approvedText != null && input.approvedText === input.translatedText) {
    return null;
  }
  return (
    findCustomPlaceholderMismatch(input.sourceText, input.translatedText, input.patterns) ??
    (input.officeMarkup ? findOfficeMarkupMismatch(input.sourceText, input.translatedText) : null)
  );
}

function findOfficeMarkupMismatch(
  sourceText: string,
  targetText: string,
): CustomPlaceholderMismatch | null {
  const expected = sourceText.match(OFFICE_MARKUP_PATTERN) ?? [];
  const actual = targetText.match(OFFICE_MARKUP_PATTERN) ?? [];
  const missing = multisetDifference(expected, actual);
  const extra = multisetDifference(actual, expected);
  return missing.length === 0 && extra.length === 0 ? null : { missing, extra };
}

/** Retry feedback for an answer that broke custom placeholders. Lists tokens, not customer text. */
export function customPlaceholderFeedback(mismatch: CustomPlaceholderMismatch): string {
  const parts: string[] = [];
  if (mismatch.missing.length > 0) {
    parts.push(`keep these placeholders exactly as written: ${mismatch.missing.join(", ")}`);
  }
  if (mismatch.extra.length > 0) {
    parts.push(`do not add placeholders the source does not have: ${mismatch.extra.join(", ")}`);
  }
  return `Placeholders: ${parts.join("; ")}.`;
}

/**
 * Instructions telling the model which tokens are placeholders, or `null` when the source texts
 * hold none. Lists up to {@link MAX_LISTED_CUSTOM_PLACEHOLDERS} distinct tokens in first-seen order.
 */
export function customPlaceholderInstructions(
  sourceTexts: Iterable<string>,
  patterns: readonly string[] | null | undefined,
): string | null {
  if (!hasPatterns(patterns)) {
    return null;
  }
  const seen = new Set<string>();
  let truncated = false;
  for (const text of sourceTexts) {
    for (const literal of customPlaceholderLiterals(text, patterns)) {
      if (seen.has(literal)) continue;
      if (seen.size === MAX_LISTED_CUSTOM_PLACEHOLDERS) {
        truncated = true;
        break;
      }
      seen.add(literal);
    }
    if (truncated) break;
  }
  if (seen.size === 0) {
    return null;
  }
  const listed = [...seen].join(", ");
  return [
    "Placeholders: the source contains protected placeholder tokens such as " +
      `${listed}${truncated ? " (and others like them)" : ""}.`,
    "Copy every placeholder token into the translation exactly as written: do not translate, " +
      "respace, escape, reformat or drop it, and do not add tokens the source does not have. " +
      "Move a token only where the target language's word order requires it.",
  ].join(" ");
}

/**
 * Splits reused translations into those that keep the source's custom placeholders and the keys
 * of those that do not, so broken reuse goes back to the model instead of into the file.
 */
export function partitionPrefillsByCustomPlaceholders(input: {
  sourceEntries: Readonly<Record<string, string>>;
  prefills: Readonly<Record<string, string>>;
  patterns: readonly string[] | null | undefined;
}): { kept: Record<string, string>; rejectedKeys: string[] } {
  if (!hasPatterns(input.patterns)) {
    return { kept: { ...input.prefills }, rejectedKeys: [] };
  }
  const kept: Record<string, string> = {};
  const rejectedKeys: string[] = [];
  for (const [key, value] of Object.entries(input.prefills)) {
    const sourceText = input.sourceEntries[key];
    if (
      sourceText !== undefined &&
      findCustomPlaceholderMismatch(sourceText, value, input.patterns)
    ) {
      rejectedKeys.push(key);
      continue;
    }
    kept[key] = value;
  }
  return { kept, rejectedKeys };
}

/** Joins job instructions, skipping empty parts; `null` when nothing is left. */
export function joinInstructions(...parts: Array<string | null | undefined>): string | null {
  const kept = parts.map((part) => part?.trim()).filter((part): part is string => Boolean(part));
  return kept.length > 0 ? kept.join("\n\n") : null;
}
