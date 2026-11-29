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
import { translationQaCheckTypes, type TranslationQaCheckType } from "./types";
import { isQaDomain, type QaDomain } from "./quality-domains";
import { isMqmSeverity, type MqmDimension, type MqmSeverity } from "./mqm";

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
 * dimension with a neutral, minor, major or critical penalty. A locale's score is
 * `100 × (1 − penalty points ÷ source words)`, the MQM per-word penalty with a reference word
 * count of 100. A locale passes when its score reaches the project's threshold and it has no
 * critical error. The web app counts the source words, since only it segments CJK and Thai
 * text into words.
 */

export const QA_SCORE_THRESHOLD_MIN = 0;
export const QA_SCORE_THRESHOLD_MAX = 100;
export const DEFAULT_QA_SCORE_THRESHOLD = 95;
/** Lowest estimated segment quality, 0–100, that does not raise a `quality_estimate` finding. */
export const DEFAULT_QA_ESTIMATION_THRESHOLD = 70;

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
};

export const DEFAULT_QA_SCORING_POLICY: QaScoringPolicy = {
  enabled: false,
  passThreshold: DEFAULT_QA_SCORE_THRESHOLD,
  penalties: {},
  estimationThreshold: DEFAULT_QA_ESTIMATION_THRESHOLD,
  domain: "general",
};

export type TranslationQaLocaleQuality = {
  score: number;
  passed: boolean;
  wordCount: number;
  penaltyPoints: number;
  criticalCount: number;
};

/** Stored on a run's summary when the project scores translations. go-svc writes it. */
export type TranslationQaQuality = {
  model: "mqm";
  /** 2 scores each finding by its own MQM dimension and severity. */
  version: 1 | 2;
  threshold: number;
  score: number;
  passed: boolean;
  wordCount: number;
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
};

const CHECK_TYPE_SET = new Set<string>(translationQaCheckTypes);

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
  if (!isRecord(raw)) return { ...DEFAULT_QA_SCORING_POLICY, penalties: {} };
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
  };
}

/** The MQM severity a check's findings get when the policy sets no penalty for it. */
export function defaultMqmSeverity(severity: "error" | "warning"): MqmSeverity {
  return severity === "error" ? "major" : "minor";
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
