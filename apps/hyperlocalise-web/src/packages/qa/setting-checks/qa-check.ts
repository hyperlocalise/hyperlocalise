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

/** Checks a project scan persists as findings. */
export const translationQaScanCheckTypes = [
  "not_localized",
  "whitespace_only",
  "same_as_source",
  "escaped_char_mismatch",
  "length",
  "placeholder_mismatch",
  "glossary_violation",
  "format",
  "spelling",
  "numbers_mismatch",
  "punctuation_mismatch",
  "character_case_mismatch",
  "unreachable_plural_case",
  "guideline",
  "quality_estimate",
  "whitespace_mismatch",
  "custom_check",
  "grammar",
  "unedited_match",
  "stray_text",
  "tag_spaces",
] as const;

export const translationQaCheckTypes = [...translationQaScanCheckTypes] as const;

export type TranslationQaCheckType = (typeof translationQaCheckTypes)[number];

/** A finding a reviewer added by hand, as an MQM error. Not a scan check. */
export const REVIEWER_ANNOTATION_CHECK_TYPE = "reviewer_annotation";

/** Every check type a stored finding can have: the scan's checks and reviewer annotations. */
export const translationQaFindingCheckTypes = [
  ...translationQaCheckTypes,
  REVIEWER_ANNOTATION_CHECK_TYPE,
] as const;

export type TranslationQaFindingCheckType = (typeof translationQaFindingCheckTypes)[number];

export const translationQaSeverities = ["error", "warning"] as const;

export type TranslationQaSeverity = (typeof translationQaSeverities)[number];
