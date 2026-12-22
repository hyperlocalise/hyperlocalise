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

export const providerQaCheckTypes = [
  "placeholder_mismatch",
  "icu_shape_mismatch",
  "missing_translation",
  "stale_unchanged_target",
  "length_expansion",
  "markdown_link",
  "html_tag_mismatch",
  "glossary_violation",
  "tone_style_issue",
  "whitespace_only_translation",
  "escaped_char_mismatch",
] as const;

export type ProviderQaCheckType = (typeof providerQaCheckTypes)[number];

export const providerQaSeverityLevels = ["error", "warning", "info"] as const;

export type ProviderQaSeverity = (typeof providerQaSeverityLevels)[number];

export type ProviderQaItemReference = {
  externalStringId: string;
  key: string;
  locale?: string;
  field?: "source" | "target";
};

export type ProviderQaFinding = {
  checkType: ProviderQaCheckType;
  severity: ProviderQaSeverity;
  message: string;
  suggestedFix?: string;
  confidence?: number;
  item: ProviderQaItemReference;
};

export type ProviderQaSummary = {
  total: number;
  byCheckType: Partial<Record<ProviderQaCheckType, number>>;
  bySeverity: Partial<Record<ProviderQaSeverity, number>>;
};

export type ProviderQaReport = {
  findings: ProviderQaFinding[];
  summary: ProviderQaSummary;
};

export type ProviderQaGlossaryTerm = {
  sourceTerm: string;
  targetTerm: string;
  targetLocale: string;
  forbidden: boolean;
  caseSensitive: boolean;
  /** True when word forms are off: only the term as written matches the source text. */
  exactFormOnly?: boolean;
  /** Admitted terms that also satisfy a preferred term. */
  acceptedTargetTerms?: string[];
  /** Higher-priority terms: the rule does not apply to source text that holds one of them. */
  overriddenBy?: GlossarySourceTerm[];
};

export type ProviderQaRunOptions = {
  targetLocales: string[];
  sourceLocale?: string | null;
  glossaryTerms?: ProviderQaGlossaryTerm[];
  lengthExpansionWarningRatio?: number;
  lengthExpansionErrorRatio?: number;
};
