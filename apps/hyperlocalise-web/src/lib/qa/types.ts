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
import type { GlossarySourceTerm } from "@/lib/glossary/glossary-term-match";
import type { MessageFormat } from "@/lib/i18n/message-format";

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

export const translationQaScanCadences = ["off", "daily"] as const;

export type TranslationQaScanCadence = (typeof translationQaScanCadences)[number];

export const translationQaRunTriggers = ["manual", "scheduled"] as const;

export type TranslationQaRunTrigger = (typeof translationQaRunTriggers)[number];

export const translationQaRunSources = ["manual", "scheduled", "workflow", "agent"] as const;

export type TranslationQaRunSource = (typeof translationQaRunSources)[number];

export const translationQaRunStatuses = ["queued", "running", "succeeded", "failed"] as const;

export type TranslationQaRunStatus = (typeof translationQaRunStatuses)[number];

export type TranslationQaGlossaryTerm = {
  sourceTerm: string;
  targetTerm: string;
  targetLocale: string;
  forbidden: boolean;
  caseSensitive: boolean;
  /** True when word forms are off: only the term as written matches the source text. */
  exactFormOnly?: boolean;
  /** Admitted terms that also satisfy a preferred term. */
  acceptedTargetTerms?: readonly string[] | null;
  /** Higher-priority terms: the rule does not apply to source text that holds one of them. */
  overriddenBy?: readonly GlossarySourceTerm[];
};

export type TranslationQaSegmentInput = {
  sourceText: string;
  targetText: string;
  sourcePath?: string | null;
  maxLength?: number | null;
  targetLocale: string;
  glossaryTerms?: readonly TranslationQaGlossaryTerm[];
  messageFormat?: MessageFormat | null;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: readonly string[] | null;
};

export type TranslationQaCheck = {
  checkType: TranslationQaCheckType;
  severity: TranslationQaSeverity;
  category: "qa" | "length" | "placeholder" | "glossary" | "syntax" | "spelling";
  message: string;
  relatedTokens: string[];
  /** Guideline passage a classifier finding can explain on demand. */
  passageId?: string;
  /** True when Luna has not yet written the quote and suggestion. */
  reasoningAvailable?: boolean;
};

export type TranslationQaSummary = {
  byCheckType: Partial<Record<TranslationQaCheckType, number>>;
  bySeverity: Partial<Record<TranslationQaSeverity, number>>;
  byLocale: Record<string, number>;
  skippedChecksByLocale?: Record<string, string[]>;
  checkVersion?: number;
  guidelineCheckHaltCode?: string;
  /** A segment or batch was skipped. Later batches still ran. */
  guidelineChecksIncomplete?: boolean;
  /** Knowledge was off or the entitlement read failed, so the checker was not called. */
  guidelineKnowledgeSkipped?: boolean;
  /** MQM score; present when the project scores translations. */
  quality?: import("./qa-scoring").TranslationQaQuality;
  /** Per-segment AI quality estimate; present when the `quality_estimate` check ran. */
  estimation?: TranslationQaEstimationSummary;
  /** The estimator failed or skipped segments, so older estimate findings stay open. */
  estimationIncomplete?: boolean;
  /** The project's content domain when it is not general. */
  qualityDomain?: import("./quality-domains").QaDomain;
  /**
   * Set when the scan checks part of the project, such as one workflow step's file and
   * languages. Findings outside it are left as they were.
   */
  scope?: TranslationQaScanScope;
};

export type TranslationQaEstimationLocale = {
  /** Translated segments in the scan. */
  segmentCount: number;
  /** Segments with a current estimate. */
  estimatedCount: number;
  averageScore: number | null;
  belowThresholdCount: number;
};

export type TranslationQaEstimationSummary = TranslationQaEstimationLocale & {
  /** Threshold the scan applied, after the domain's floor. */
  threshold: number;
  domain: import("./quality-domains").QaDomain;
  byLocale: Record<string, TranslationQaEstimationLocale>;
};

export type TranslationQaScanScope = {
  /** Only the strings of this source file. */
  repositorySourceFileId?: string;
  /** Only the strings of these source files: a workflow's check of several files. */
  repositorySourceFileIds?: string[];
  /** Only these strings (translation key ids): a workflow's check of chosen strings. */
  translationKeyIds?: string[];
  /** Only these target locales, each one of the project's. */
  targetLocales?: string[];
};
