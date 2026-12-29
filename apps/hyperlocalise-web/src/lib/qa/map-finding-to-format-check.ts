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
import type {
  ContentEditorFormatCheck,
  ContentEditorFormatCheckCategory,
} from "@/packages/strings/describing-strings/string-types";

import {
  AI_SPELLING_FORMAT_CHECK_PREFIX,
  GRAMMAR_FORMAT_CHECK_PREFIX,
} from "@/packages/content-editor/showing-checks/grammar-check-rules";
import {
  aiChecksSpelling,
  QA_CUSTOM_CHECK_ID_PREFIX,
} from "@/packages/qa/setting-checks/qa-policy";
import { UNEDITED_MATCH_CHECK_ID } from "@/lib/qa/unedited-match";
import type {
  TranslationQaCheckType,
  TranslationQaSeverity,
} from "@/packages/qa/setting-checks/qa-check";

const CHECK_LABELS: Record<TranslationQaCheckType, string> = {
  format: "Format & ICU",
  spelling: "Spelling",
  numbers_mismatch: "Numbers",
  punctuation_mismatch: "Punctuation",
  character_case_mismatch: "Capitalization",
  unreachable_plural_case: "Plural cases",
  stray_text: "Stray text",
  tag_spaces: "Spaces around tags",
  not_localized: "Translation",
  whitespace_only: "Whitespace",
  same_as_source: "Same as source",
  escaped_char_mismatch: "Escaped characters",
  length: "Length",
  placeholder_mismatch: "Placeholders",
  glossary_violation: "Glossary",
  guideline: "Guideline",
  quality_estimate: "Estimated quality",
  whitespace_mismatch: "Leading & trailing spaces",
  custom_check: "Custom check",
  grammar: "Grammar",
  unedited_match: "Unedited TM match",
};

const CHECK_CATEGORIES: Record<TranslationQaCheckType, ContentEditorFormatCheckCategory> = {
  format: "syntax",
  spelling: "spelling",
  numbers_mismatch: "qa",
  punctuation_mismatch: "qa",
  character_case_mismatch: "qa",
  unreachable_plural_case: "qa",
  stray_text: "qa",
  tag_spaces: "qa",
  not_localized: "qa",
  whitespace_only: "qa",
  same_as_source: "qa",
  escaped_char_mismatch: "qa",
  length: "length",
  placeholder_mismatch: "placeholder",
  glossary_violation: "glossary",
  guideline: "qa",
  quality_estimate: "qa",
  whitespace_mismatch: "syntax",
  custom_check: "qa",
  grammar: "qa",
  unedited_match: "qa",
};

/** IDs that match go-svc so CAT can dedupe live and scan rows. */
export const SCAN_FORMAT_CHECK_IDS: Record<TranslationQaCheckType, string> = {
  format: "scan-format",
  spelling: "spelling",
  numbers_mismatch: "qa-numbers-mismatch",
  punctuation_mismatch: "qa-punctuation-mismatch",
  character_case_mismatch: "qa-character-case-mismatch",
  unreachable_plural_case: "qa-unreachable-plural-case",
  stray_text: "qa-stray-text",
  tag_spaces: "qa-tag-spaces",
  not_localized: "qa-not-localized",
  whitespace_only: "qa-whitespace-only",
  same_as_source: "qa-same-as-source",
  escaped_char_mismatch: "qa-escaped-char-mismatch",
  length: "length",
  placeholder_mismatch: "scan-placeholder-mismatch",
  glossary_violation: "scan-glossary-violation",
  guideline: "guideline",
  quality_estimate: "scan-quality-estimate",
  whitespace_mismatch: "format-whitespace-profile",
  custom_check: "qa-custom-check",
  grammar: "qa-grammar",
  unedited_match: UNEDITED_MATCH_CHECK_ID,
};

export type TranslationQaFindingLike = {
  checkType: string;
  severity: TranslationQaSeverity;
  category: string;
  message: string;
  relatedTokens: string[];
  sourceText: string;
  targetText: string;
  translationKeyId?: string | null;
  key: string;
  targetLocale: string;
  sourcePath?: string | null;
  /** The guideline text the finding cites, once it is explained. */
  passageText?: string | null;
  /** Review state of the finding. Absent on responses from before it was returned. */
  status?: "open" | "ignored" | "resolved";
};

export function mapQaFindingToFormatCheck(
  finding: TranslationQaFindingLike,
): ContentEditorFormatCheck | null {
  if (!isTranslationQaCheckType(finding.checkType)) {
    return null;
  }

  return {
    // A string can fail several of the project's own rules, or have several mistakes that AI
    // found; the message tells them apart.
    id:
      finding.checkType === "custom_check"
        ? `${QA_CUSTOM_CHECK_ID_PREFIX}${finding.message}`
        : finding.checkType === "grammar"
          ? `${GRAMMAR_FORMAT_CHECK_PREFIX}${finding.message}`
          : finding.checkType === "spelling" && aiChecksSpelling(finding.targetLocale)
            ? `${AI_SPELLING_FORMAT_CHECK_PREFIX}${finding.message}`
            : SCAN_FORMAT_CHECK_IDS[finding.checkType],
    label: CHECK_LABELS[finding.checkType],
    status: finding.severity === "error" ? "fail" : "warn",
    message: finding.message,
    category: CHECK_CATEGORIES[finding.checkType],
    relatedTokens: finding.relatedTokens,
    ...(finding.passageText ? { passageText: finding.passageText } : {}),
  };
}

/** English label for a scan check type; the check type itself when unknown. */
export function translationQaCheckLabel(checkType: string): string {
  return isTranslationQaCheckType(checkType) ? CHECK_LABELS[checkType] : checkType;
}

export function isTranslationQaCheckType(value: string): value is TranslationQaCheckType {
  return value in SCAN_FORMAT_CHECK_IDS;
}

export function formatChecksFromScanFindings(
  findings: readonly TranslationQaFindingLike[],
  segment: { id: string; key: string; targetLocale: string; sourceText: string },
  value: string,
): ContentEditorFormatCheck[] {
  return findings.flatMap((finding) => {
    const matchesSegment = finding.translationKeyId === segment.id || finding.key === segment.key;
    // A reviewer ignored it, or a later scan closed it: it is no longer a live issue and
    // must not block a save.
    if (finding.status !== undefined && finding.status !== "open") {
      return [];
    }
    if (
      !matchesSegment ||
      finding.targetLocale !== segment.targetLocale ||
      finding.targetText !== value ||
      finding.sourceText !== segment.sourceText
    ) {
      return [];
    }
    const check = mapQaFindingToFormatCheck(finding);
    return check ? [check] : [];
  });
}
