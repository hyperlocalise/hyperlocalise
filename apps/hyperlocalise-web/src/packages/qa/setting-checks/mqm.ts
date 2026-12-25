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

/**
 * The MQM 2.0 core error typology: dimensions, their subcategories and severities.
 *
 * go-svc owns scoring (apps/go-svc/qa-report-mqm.go). This module mirrors its catalogue so
 * the web app can validate AI output and label findings. Keep the two lists identical.
 */

export const mqmDimensions = [
  "terminology",
  "accuracy",
  "linguistic_conventions",
  "style",
  "locale_conventions",
  "audience_appropriateness",
  "design_and_markup",
] as const;
export type MqmDimension = (typeof mqmDimensions)[number];

/** Neutral records an issue that costs no points, such as a preferential change. */
export const mqmSeverities = ["neutral", "minor", "major", "critical"] as const;
export type MqmSeverity = (typeof mqmSeverities)[number];

/** MQM 2.0 default severity multipliers. Shown in the UI; go-svc applies them. */
export const MQM_SEVERITY_WEIGHTS: Record<MqmSeverity, number> = {
  neutral: 0,
  minor: 1,
  major: 5,
  critical: 25,
};

export const mqmSubcategoriesByDimension = {
  terminology: ["inconsistent_with_termbase", "inconsistent_use_of_terminology", "wrong_term"],
  accuracy: [
    "mistranslation",
    "overtranslation",
    "undertranslation",
    "addition",
    "omission",
    "do_not_translate",
    "untranslated",
  ],
  linguistic_conventions: [
    "grammar",
    "punctuation",
    "spelling",
    "unintelligible",
    "character_encoding",
    "textual_conventions",
  ],
  style: [
    "organizational_style",
    "third_party_style",
    "inconsistent_with_external_reference",
    "language_register",
    "awkward_style",
    "unidiomatic_style",
    "inconsistent_style",
  ],
  locale_conventions: [
    "number_format",
    "currency_format",
    "measurement_format",
    "time_format",
    "date_format",
    "address_format",
    "telephone_format",
    "shortcut_key",
  ],
  audience_appropriateness: ["culture_specific_reference", "offensive", "end_user_suitability"],
  design_and_markup: [
    "layout",
    "markup_tag",
    "truncation_text_expansion",
    "missing_text",
    "link_cross_reference",
  ],
} as const satisfies Record<MqmDimension, readonly string[]>;

export type MqmSubcategory = (typeof mqmSubcategoriesByDimension)[MqmDimension][number];

export const mqmSubcategories = mqmDimensions.flatMap(
  (dimension) => mqmSubcategoriesByDimension[dimension],
) as readonly MqmSubcategory[];

export const mqmFindingOrigins = ["automatic", "ai", "reviewer"] as const;
export type MqmFindingOrigin = (typeof mqmFindingOrigins)[number];

const DIMENSION_SET = new Set<string>(mqmDimensions);
const SEVERITY_SET = new Set<string>(mqmSeverities);

export function isMqmDimension(value: unknown): value is MqmDimension {
  return typeof value === "string" && DIMENSION_SET.has(value);
}

export function isMqmSeverity(value: unknown): value is MqmSeverity {
  return typeof value === "string" && SEVERITY_SET.has(value);
}

export function isMqmSubcategoryOf(
  dimension: MqmDimension,
  value: unknown,
): value is MqmSubcategory {
  return (
    typeof value === "string" &&
    (mqmSubcategoriesByDimension[dimension] as readonly string[]).includes(value)
  );
}

/** The error or warning a QA finding shows for an MQM severity. */
export function qaSeverityForMqm(severity: MqmSeverity) {
  return severity === "major" || severity === "critical"
    ? ("error" as const)
    : ("warning" as const);
}

/** An MQM error the AI annotator marked in one translation. */
export type QeAnnotatedError = {
  /** The marked words, copied from the translation. Empty for an omission. */
  text: string;
  /** UTF-16 offsets of `text` in the translation, or null when it was not found there. */
  spanStart: number | null;
  spanEnd: number | null;
  dimension: MqmDimension;
  subcategory: MqmSubcategory | null;
  severity: MqmSeverity;
  explanation: string;
};

/**
 * Finds the marked words in the translation. Models quote text more reliably than they count
 * characters, so the annotator returns the words and this finds their offsets. Words that are
 * not in the translation get no span: the error still counts, on the whole segment.
 */
export function locateMqmSpan(
  target: string,
  text: string,
): { spanStart: number; spanEnd: number } | null {
  const needle = text.trim();
  if (!needle) return null;
  const index = target.indexOf(needle);
  if (index !== -1) return { spanStart: index, spanEnd: index + needle.length };
  const folded = target.toLocaleLowerCase();
  const foldedIndex = folded.indexOf(needle.toLocaleLowerCase());
  // Lowercasing can change length in a few scripts; use the match only when it did not.
  if (foldedIndex !== -1 && folded.length === target.length) {
    return { spanStart: foldedIndex, spanEnd: foldedIndex + needle.length };
  }
  return null;
}
