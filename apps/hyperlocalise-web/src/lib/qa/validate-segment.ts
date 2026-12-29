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
  glossaryTermsForTargetLocale,
  validateGlossaryTermsInTranslation,
} from "@/lib/glossary/validate-glossary-terms-in-translation";
import {
  extractI18nextNestingPlaceholders,
  extractInterpolationPlaceholders,
  maskInterpolationPlaceholders,
} from "@/lib/i18n/interpolation-placeholders";
import {
  type MessageFormat,
  messageFormatParsesIcu,
  messageFormatParsesInterpolations,
  normalizeMessageFormat,
} from "@/lib/i18n/message-format";
import { extractCustomPlaceholderSpans } from "@/lib/i18n/placeholder-patterns";

import { charactersOverLimit } from "@/packages/strings/describing-strings/translation-length";
import type {
  TranslationQaCheck,
  TranslationQaGlossaryTerm,
  TranslationQaSegmentInput,
} from "./types";
import type { TranslationQaCheckType } from "@/packages/qa/setting-checks/qa-check";

const PLACEHOLDER_PATTERN = /\{[^{}\s]+\}|%\d*\$?[sd]|%\w+/gu;
// An ICU plural, selectordinal or select block: `{count, plural, …}`.
const ICU_BRANCH_BLOCK_PATTERN = /\{\s*[^{}\s,]+\s*,\s*(?:plural|selectordinal|select)\s*,/u;
const PRINTF_PLACEHOLDER_PATTERN = /%\d*\$?[sd]|%\w+/gu;
// Ingest sentinels for markup the file writer restores (\x1eHL<family>PH_<hex>_<n>\x1f).
const INTERNAL_MARKUP_PATTERN = new RegExp(
  `${String.fromCharCode(0x1e)}HL(MD|HT|LQ|UE|OX|JN)PH_[A-Za-z0-9]+_(\\d+)${String.fromCharCode(0x1f)}`,
  "gu",
);

function collectPlaceholders(
  value: string,
  format: MessageFormat,
  placeholderPatterns: readonly string[] | null | undefined,
) {
  const markup = [...value.matchAll(INTERNAL_MARKUP_PATTERN)].map(
    (match) => `${match[1]}#${match[2]}`,
  );
  const withoutMarkup = value.replace(INTERNAL_MARKUP_PATTERN, "");
  // Custom matches are removed before the built-in scan so one token is not counted twice.
  const custom = extractCustomPlaceholderSpans(withoutMarkup, placeholderPatterns);
  let remainder = withoutMarkup;
  for (const span of custom.toReversed()) {
    remainder = `${remainder.slice(0, span.start)} ${remainder.slice(span.end)}`;
  }
  return [
    ...markup,
    ...custom.map((span) => span.literal),
    ...collectFormatPlaceholders(remainder, format),
  ];
}

function collectFormatPlaceholders(value: string, format: MessageFormat) {
  const classicPattern = messageFormatParsesIcu(format)
    ? PLACEHOLDER_PATTERN
    : PRINTF_PLACEHOLDER_PATTERN;
  if (!messageFormatParsesInterpolations(format)) {
    return [...value.matchAll(classicPattern)].map((match) => match[0]!);
  }
  const interpolationSpans = extractInterpolationPlaceholders(value);
  const interpolations = interpolationSpans.map((span) => span.literal);
  const nesting = extractI18nextNestingPlaceholders(value);
  const remainder = maskInterpolationPlaceholders(value, interpolationSpans);
  const classic = [...remainder.matchAll(classicPattern)].map((match) => match[0]!);
  return [...interpolations, ...nesting, ...classic];
}

function leftoverPlaceholders(sourceTokens: readonly string[], targetTokens: readonly string[]) {
  const remaining = [...targetTokens];
  const absent: string[] = [];
  for (const token of sourceTokens) {
    const index = remaining.indexOf(token);
    if (index === -1) {
      absent.push(token);
    } else {
      remaining.splice(index, 1);
    }
  }
  return { absent, extra: remaining };
}

function describeIntroducedEscapedChars(tokens: readonly string[]) {
  if (tokens.length === 0) {
    return "Target introduces escaped characters that are not in the source.";
  }
  if (tokens.length === 1) {
    return `Target introduces escaped characters (${tokens[0]}) that are not in the source.`;
  }
  return `Target introduces escaped characters (${tokens.join(", ")}) that are not in the source.`;
}

function isHexByte(value: string) {
  const code = value.charCodeAt(0);
  return (code >= 48 && code <= 57) || (code >= 97 && code <= 102) || (code >= 65 && code <= 70);
}

function isControlCodePoint(codePoint: number) {
  return (codePoint >= 0 && codePoint <= 0x1f) || (codePoint >= 0x7f && codePoint <= 0x9f);
}

function controlCharToken(codePoint: number) {
  switch (codePoint) {
    case 0x09:
      return "\\t";
    case 0x0a:
      return "\\n";
    case 0x0d:
      return "\\r";
    case 0x0b:
      return "\\v";
    case 0x0c:
      return "\\f";
    default:
      if (isControlCodePoint(codePoint)) {
        return `\\u${codePoint.toString(16).padStart(4, "0")}`;
      }
      return "";
  }
}

function extractControlCharTokens(value: string) {
  const tokens: string[] = [];
  for (const character of value) {
    const token = controlCharToken(character.codePointAt(0) ?? -1);
    if (token) {
      tokens.push(token);
    }
  }
  return tokens;
}

function readSpecialCharLiteral(value: string, start: number) {
  if (value[start] !== "\\") {
    return null;
  }

  const rest = value.slice(start);
  if (rest.startsWith("\\r\\n")) {
    return { token: "\\r\\n", width: 4 };
  }
  if (rest.startsWith("\\r")) {
    return { token: "\\r", width: 2 };
  }
  if (rest.startsWith("\\n")) {
    return { token: "\\n", width: 2 };
  }
  if (rest.startsWith("\\t")) {
    return { token: "\\t", width: 2 };
  }

  if (rest.startsWith("\\u") || rest.startsWith("\\U")) {
    const hexLen = rest[1] === "U" ? 8 : 4;
    if (start + 2 + hexLen > value.length) {
      return null;
    }
    const hex = value.slice(start + 2, start + 2 + hexLen);
    for (const digit of hex) {
      if (!isHexByte(digit)) {
        return null;
      }
    }
    return { token: value.slice(start, start + 2 + hexLen), width: 2 + hexLen };
  }

  if (rest.startsWith("\\x")) {
    let end = start + 2;
    while (end < value.length && end < start + 4 && isHexByte(value[end] ?? "")) {
      end += 1;
    }
    if (end === start + 2) {
      return null;
    }
    return { token: value.slice(start, end), width: end - start };
  }

  return null;
}

function extractSpecialCharLiterals(value: string) {
  if (!value.includes("\\")) {
    return [];
  }

  const tokens: string[] = [];
  for (let index = 0; index < value.length;) {
    if (value[index] !== "\\") {
      index += 1;
      continue;
    }
    const literal = readSpecialCharLiteral(value, index);
    if (literal) {
      tokens.push(literal.token);
      index += literal.width;
      continue;
    }
    index += 1;
  }
  return tokens;
}

function extraTokens(got: readonly string[], expected: readonly string[]) {
  const expectedCounts = new Map<string, number>();
  for (const token of expected) {
    expectedCounts.set(token, (expectedCounts.get(token) ?? 0) + 1);
  }

  const extras: string[] = [];
  const seen = new Set<string>();
  for (const token of got) {
    const remaining = expectedCounts.get(token) ?? 0;
    if (remaining > 0) {
      expectedCounts.set(token, remaining - 1);
      continue;
    }
    if (seen.has(token)) {
      continue;
    }
    seen.add(token);
    extras.push(token);
  }
  return extras;
}

/**
 * Escape sequences and control characters that appear in target but not source.
 * Matches go-svc `IntroducedEscapedChars`: literal `\t` `\n` `\r` `\r\n` `\u`
 * `\U` `\x`, plus decoded Cc controls including `\v` `\f` NUL, backspace, and C1.
 */
export function introducedEscapedChars(source: string, target: string) {
  if (!target || target === source) {
    return [];
  }

  const hasLiteralEscapes = target.includes("\\");
  const controlTokens = extractControlCharTokens(target);
  if (!hasLiteralEscapes && controlTokens.length === 0) {
    return [];
  }

  const extras: string[] = [];
  if (hasLiteralEscapes) {
    extras.push(
      ...extraTokens(extractSpecialCharLiterals(target), extractSpecialCharLiterals(source)),
    );
  }
  if (controlTokens.length > 0) {
    extras.push(...extraTokens(controlTokens, extractControlCharTokens(source)));
  }
  return [...new Set(extras)].toSorted();
}

function glossaryTermsForLocale(
  terms: readonly TranslationQaGlossaryTerm[] | undefined,
  targetLocale: string,
) {
  if (!terms || terms.length === 0) {
    return [];
  }
  return glossaryTermsForTargetLocale(terms, targetLocale);
}

/**
 * A translation with no text gets one check only, as in Go's `ValidateSegment`: `whitespace_only`
 * for only spaces, else `not_localized`, which also covers only spaces when `whitespace_only` is
 * not run.
 */
function blankTargetCheck(
  source: string,
  target: string,
  runs: (checkType: TranslationQaCheckType) => boolean,
): TranslationQaCheck | null {
  if (target.trim() !== "") {
    return null;
  }
  if (target !== "" && runs("whitespace_only")) {
    return {
      checkType: "whitespace_only",
      severity: "warning",
      category: "qa",
      message: "Target value contains only whitespace.",
      relatedTokens: [],
    };
  }
  if (!runs("not_localized")) {
    return null;
  }
  return {
    checkType: "not_localized",
    severity: "error",
    category: "qa",
    message:
      source.trim() === ""
        ? "Target value is empty while source is also empty."
        : "Target value is empty.",
    relatedTokens: [],
  };
}

/** `runs` tells which checks the caller keeps. The caller still filters the result itself. */
export function validateTranslationSegment(
  input: TranslationQaSegmentInput,
  runs: (checkType: TranslationQaCheckType) => boolean = () => true,
): TranslationQaCheck[] {
  const checks: TranslationQaCheck[] = [];
  const source = input.sourceText;
  const target = input.targetText;
  const blank = blankTargetCheck(source, target, runs);
  if (blank) {
    return [blank];
  }
  const sourceTrimmed = source.trim();
  const targetTrimmed = target.trim();

  if (targetTrimmed !== "" && sourceTrimmed !== "" && sourceTrimmed === targetTrimmed) {
    checks.push({
      checkType: "same_as_source",
      severity: "warning",
      category: "qa",
      message: "Target value matches source.",
      relatedTokens: [],
    });
  }

  const escapedTokens = introducedEscapedChars(source, target);
  if (escapedTokens.length > 0) {
    checks.push({
      checkType: "escaped_char_mismatch",
      severity: "warning",
      category: "qa",
      message: describeIntroducedEscapedChars(escapedTokens),
      relatedTokens: escapedTokens,
    });
  }

  if (charactersOverLimit(target, input.maxLength, input.messageFormat) > 0) {
    checks.push({
      checkType: "length",
      severity: "error",
      category: "length",
      message: `Translation exceeds ${input.maxLength} characters.`,
      relatedTokens: [],
    });
  }

  if (targetTrimmed !== "") {
    const format = normalizeMessageFormat(input.messageFormat);
    let sourceTokens = collectPlaceholders(source, format, input.placeholderPatterns);
    let targetTokens = collectPlaceholders(target, format, input.placeholderPatterns);
    // A plural or select repeats its placeholders in every branch, and the target
    // locale can have more plural forms than the source. Go compares those counts
    // branch by branch; this fallback only checks which placeholders appear.
    if (
      messageFormatParsesIcu(format) &&
      (ICU_BRANCH_BLOCK_PATTERN.test(source) || ICU_BRANCH_BLOCK_PATTERN.test(target))
    ) {
      sourceTokens = [...new Set(sourceTokens)];
      targetTokens = [...new Set(targetTokens)];
    }
    const { absent, extra } = leftoverPlaceholders(sourceTokens, targetTokens);
    if (absent.length > 0 || extra.length > 0) {
      checks.push({
        checkType: "placeholder_mismatch",
        severity: "error",
        category: "placeholder",
        message:
          absent.length > 0
            ? `Target is missing placeholders (${absent.join(", ")}).`
            : `Target introduces placeholders (${extra.join(", ")}) that are not in the source.`,
        relatedTokens: [...new Set([...absent, ...extra])],
      });
    }
  }

  const localeTerms = glossaryTermsForLocale(input.glossaryTerms, input.targetLocale);
  if (localeTerms.length > 0 && targetTrimmed !== "") {
    const failures = validateGlossaryTermsInTranslation({
      sourceText: source,
      translatedText: target,
      terms: localeTerms.map((term) => ({
        sourceTerm: term.sourceTerm,
        targetTerm: term.targetTerm,
        targetLocale: term.targetLocale,
        forbidden: term.forbidden,
        caseSensitive: term.caseSensitive,
        exactFormOnly: term.exactFormOnly,
        acceptedTargetTerms: term.acceptedTargetTerms,
        overriddenBy: term.overriddenBy,
      })),
    });
    for (const failure of failures) {
      checks.push({
        checkType: "glossary_violation",
        severity: failure.forbidden ? "error" : "warning",
        category: "glossary",
        message:
          failure.reason === "contains_forbidden_term"
            ? `Forbidden term "${failure.targetTerm}" appears in the target.`
            : `Glossary term "${failure.sourceTerm}" requires "${failure.targetTerm}".`,
        relatedTokens: [failure.targetTerm],
      });
    }
  }

  return checks;
}
