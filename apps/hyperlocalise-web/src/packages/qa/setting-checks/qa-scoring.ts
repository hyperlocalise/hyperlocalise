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
import { translationQaCheckTypes, type TranslationQaCheckType } from "./qa-check";
import { isQaDomain, type QaDomain } from "./quality-domains";
import {
  isMqmDimension,
  isMqmSeverity,
  MQM_SEVERITY_WEIGHTS,
  type MqmDimension,
  type MqmSeverity,
} from "./mqm";

export {
  MQM_SEVERITY_WEIGHTS,
  mqmDimensions,
  mqmSeverities,
  type MqmDimension,
  type MqmSeverity,
} from "./mqm";

/**
 * MQM scoring policy for QA scans.
 *
 * go-svc scores (apps/go-svc/qa-report-quality.go): every finding is an error in one MQM
 * dimension with a neutral, minor, major or critical penalty. Its points are the severity's
 * points times the dimension's weight. A locale's score is
 * `100 × (1 − penalty points ÷ source words)`, the MQM per-word penalty with a reference word
 * count of 100. A locale passes when its score reaches the project's threshold and it has no
 * critical error. The web app counts the source words, since only it segments CJK and Thai
 * text into words.
 *
 * The score measures the translations that exist: missing translations cost nothing and
 * their words are left out, so completion is reported on its own. The same error repeated
 * across strings is charged once, and an AI-marked error that repeats an automatic finding on
 * the same segment is charged once, at the more severe of the two.
 */

export const QA_SCORE_THRESHOLD_MIN = 0;
export const QA_SCORE_THRESHOLD_MAX = 100;
export const DEFAULT_QA_SCORE_THRESHOLD = 95;
/** Lowest estimated segment quality, 0–100, that does not raise a `quality_estimate` finding. */
export const DEFAULT_QA_ESTIMATION_THRESHOLD = 70;
/** A dimension's weight multiplies its errors' points; 1 is the MQM default. */
export const DEFAULT_QA_DIMENSION_WEIGHT = 1;
export const QA_DIMENSION_WEIGHT_MAX = 10;
export const QA_SEVERITY_POINTS_MAX = 100;

/**
 * Checks whose findings get a gentler default than their QA level: a string a few characters
 * too long is a minor layout issue, not a major error. Mirrors qaDefaultCheckPenalties in
 * apps/go-svc/qa-report-mqm.go.
 */
export const QA_DEFAULT_CHECK_PENALTIES: Partial<Record<TranslationQaCheckType, MqmSeverity>> = {
  length: "minor",
};

/**
 * Checks that report missing translations. They measure completion, not quality, so they cost
 * no points. Mirrors qaUnscoredCheckTypes in apps/go-svc/qa-report-mqm.go.
 */
export const QA_UNSCORED_CHECK_TYPES: ReadonlySet<TranslationQaCheckType> = new Set([
  "not_localized",
  "whitespace_only",
]);

export type QaScoringPolicy = {
  enabled: boolean;
  /** Lowest passing score, 0–100. */
  passThreshold: number;
  /** Penalty per check; a check left out uses its QA severity (warning → minor, error → major). */
  penalties: Partial<Record<TranslationQaCheckType, MqmSeverity>>;
  /**
   * Segments the quality estimate scores below this get a `quality_estimate` finding. The
   * domain profile can raise it; see `effectiveEstimationThreshold`.
   */
  estimationThreshold: number;
  /** Content domain: sets the estimate's guidance, a threshold floor and mandatory review. */
  domain: QaDomain;
  /** Weight per dimension, 0–10; a dimension left out weighs 1. */
  dimensionWeights: Partial<Record<MqmDimension, number>>;
  /** Points per severity, 0–100; a severity left out uses the MQM default. */
  severityPoints: Partial<Record<MqmSeverity, number>>;
};

export const DEFAULT_QA_SCORING_POLICY: QaScoringPolicy = {
  enabled: false,
  passThreshold: DEFAULT_QA_SCORE_THRESHOLD,
  penalties: {},
  estimationThreshold: DEFAULT_QA_ESTIMATION_THRESHOLD,
  domain: "general",
  dimensionWeights: {},
  severityPoints: {},
};

export type TranslationQaLocaleQuality = {
  score: number;
  passed: boolean;
  /** Source words of the translated segments the score covers. */
  wordCount: number;
  /** Source words of every checked segment, translated or not. Missing on older scans. */
  totalWordCount?: number;
  penaltyPoints: number;
  criticalCount: number;
};

/** The score from findings a reviewer added, reclassified or reviewed. */
export type TranslationQaHumanQuality = {
  score: number;
  passed: boolean;
  penaltyPoints: number;
  criticalCount: number;
  findingCount: number;
  byLocale: Record<
    string,
    {
      score: number;
      passed: boolean;
      penaltyPoints: number;
      criticalCount: number;
      findingCount: number;
    }
  >;
};

/** Why a finding costs nothing in the score. */
export type QaUncountedReason = "repeat" | "duplicate" | "unscored";

/** Stored on a run's summary when the project scores translations. go-svc writes it. */
export type TranslationQaQuality = {
  model: "mqm";
  /**
   * 2 scores each finding by its own MQM dimension and severity. 3 charges repeats and
   * duplicates once, leaves missing translations out and applies the project's weights.
   */
  version: 1 | 2 | 3;
  threshold: number;
  score: number;
  passed: boolean;
  wordCount: number;
  totalWordCount?: number;
  penaltyPoints: number;
  criticalCount: number;
  byLocale: Record<string, TranslationQaLocaleQuality>;
  penaltyByDimension: Partial<Record<MqmDimension, number>>;
  /** Scored findings per dimension and severity. Missing on version 1 scans. */
  errorsByDimension?: Partial<Record<MqmDimension, number>>;
  errorsBySeverity?: Partial<Record<MqmSeverity, number>>;
  /**
   * Per-check penalty overrides the score used. go-svc rescoring after a review reads them so
   * a later policy change does not alter an earlier scan's score. Missing on older scans.
   */
  penalties?: Partial<Record<TranslationQaCheckType, MqmSeverity>>;
  /** Findings that cost nothing, by reason. Missing before version 3. */
  uncountedFindings?: Partial<Record<QaUncountedReason, number>>;
  /** The weights the score used. Missing on scans before weights existed (MQM defaults). */
  dimensionWeights?: Partial<Record<MqmDimension, number>>;
  severityPoints?: Partial<Record<MqmSeverity, number>>;
  /** Present from version 3. */
  human?: TranslationQaHumanQuality;
};

const CHECK_TYPE_SET = new Set<string>(translationQaCheckTypes);

function readNumberRecord<K extends string>(
  raw: unknown,
  isKey: (value: unknown) => value is K,
  max: number,
): Partial<Record<K, number>> {
  const values: Partial<Record<K, number>> = {};
  if (!isRecord(raw)) return values;
  for (const [key, value] of Object.entries(raw)) {
    if (isKey(key) && typeof value === "number" && Number.isFinite(value)) {
      if (value >= 0 && value <= max) values[key] = value;
    }
  }
  return values;
}

function clampThreshold(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(QA_SCORE_THRESHOLD_MAX, Math.max(QA_SCORE_THRESHOLD_MIN, value))
    : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads a stored or submitted policy, dropping anything it does not recognise. */
export function resolveQaScoringPolicy(raw: unknown): QaScoringPolicy {
  if (!isRecord(raw)) {
    return {
      ...DEFAULT_QA_SCORING_POLICY,
      penalties: {},
      dimensionWeights: {},
      severityPoints: {},
    };
  }
  const threshold = clampThreshold(raw.passThreshold, DEFAULT_QA_SCORE_THRESHOLD);
  const penalties: QaScoringPolicy["penalties"] = {};
  if (isRecord(raw.penalties)) {
    for (const [checkType, severity] of Object.entries(raw.penalties)) {
      if (CHECK_TYPE_SET.has(checkType) && isMqmSeverity(severity)) {
        penalties[checkType as TranslationQaCheckType] = severity;
      }
    }
  }
  return {
    enabled: raw.enabled === true,
    passThreshold: threshold,
    penalties,
    estimationThreshold: clampThreshold(raw.estimationThreshold, DEFAULT_QA_ESTIMATION_THRESHOLD),
    domain: isQaDomain(raw.domain) ? raw.domain : "general",
    dimensionWeights: readNumberRecord(
      raw.dimensionWeights,
      isMqmDimension,
      QA_DIMENSION_WEIGHT_MAX,
    ),
    severityPoints: readNumberRecord(raw.severityPoints, isMqmSeverity, QA_SEVERITY_POINTS_MAX),
  };
}

/** The MQM severity a check's findings get when the policy sets no penalty for it. */
export function defaultMqmSeverity(
  severity: "error" | "warning",
  checkType?: TranslationQaCheckType,
): MqmSeverity {
  const checkDefault = checkType ? QA_DEFAULT_CHECK_PENALTIES[checkType] : undefined;
  if (checkDefault) return checkDefault;
  return severity === "error" ? "major" : "minor";
}

/** Points a severity costs under the policy, before the dimension's weight. */
export function qaSeverityPoints(
  severity: MqmSeverity,
  severityPoints: Partial<Record<MqmSeverity, number>> | undefined,
) {
  return severityPoints?.[severity] ?? MQM_SEVERITY_WEIGHTS[severity];
}

/** Scripts written without spaces between words. */
const UNSPACED_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

const wordSegmenters = new Map<string, Intl.Segmenter>();

function wordSegmenter(locale: string) {
  let segmenter = wordSegmenters.get(locale);
  if (!segmenter) {
    try {
      segmenter = new Intl.Segmenter(locale, { granularity: "word" });
    } catch {
      segmenter = new Intl.Segmenter("und", { granularity: "word" });
    }
    wordSegmenters.set(locale, segmenter);
  }
  return segmenter;
}

/**
 * Source words for the MQM score. Text separated by spaces counts space-separated tokens.
 * Text with Chinese, Japanese, Thai, Lao, Khmer or Burmese counts the words a dictionary
 * segmenter finds, so those languages are not scored as if a sentence were one word.
 */
export function countSourceWords(text: string, locale: string) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  if (!UNSPACED_SCRIPT.test(trimmed)) return trimmed.split(/\s+/u).length;
  let words = 0;
  for (const segment of wordSegmenter(locale).segment(trimmed)) {
    if (segment.isWordLike) words += 1;
  }
  return words;
}
