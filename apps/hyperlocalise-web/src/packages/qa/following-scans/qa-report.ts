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
import type { TranslationQaQuality } from "@/packages/qa/setting-checks/qa-scoring";
import type { QaDomain } from "@/packages/qa/setting-checks/quality-domains";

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
  domain: QaDomain;
  byLocale: Record<string, TranslationQaEstimationLocale>;
};

/** One scan of a project, and what it found. */
export type ProjectQaReport = {
  id: string;
  projectId: string;
  trigger: string;
  status: string;
  segmentCount: number;
  findingCount: number;
  errorCount: number;
  warningCount: number;
  summary: {
    byCheckType: Record<string, number>;
    bySeverity: Record<string, number>;
    byLocale: Record<string, number>;
    checkVersion?: number;
    skippedChecksByLocale?: Record<string, string[]>;
    guidelineCheckHaltCode?: string;
    guidelineChecksIncomplete?: boolean;
    guidelineKnowledgeSkipped?: boolean;
    quality?: TranslationQaQuality;
    estimation?: TranslationQaEstimationSummary;
    estimationIncomplete?: boolean;
    /** The grammar check did not reach every string. */
    grammarIncomplete?: boolean;
    /** Segments the checks could not run on; they have no findings from this scan. */
    uncheckedSegmentCount?: number;
    /** Reviewer decisions from earlier scans did not carry over. */
    carryIncomplete?: boolean;
    /** The MQM score could not be calculated. */
    scoreUnavailable?: boolean;
    qualityDomain?: QaDomain;
  };
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  /** Last progress the scan reported. Absent from servers that predate the heartbeat. */
  updatedAt?: string;
};

/** A project's latest scan, in the list of every project. */
export type WorkspaceQaReportRow = {
  projectId: string;
  projectName: string;
  cadence: "off" | "daily";
  lastRunAt: string | null;
  lastSuccessfulAt: string | null;
  /** Counts from the completed scan before `report`, when there is one. */
  previousSuccessful?: { errorCount: number; warningCount: number } | null;
  report: {
    id: string;
    projectId: string;
    trigger: string;
    status: string;
    segmentCount: number;
    findingCount: number;
    errorCount: number;
    warningCount: number;
    summary: {
      byCheckType: Record<string, number>;
      bySeverity: Record<string, number>;
      byLocale: Record<string, number>;
      checkVersion?: number;
      skippedChecksByLocale?: Record<string, string[]>;
      guidelineCheckHaltCode?: string;
      guidelineChecksIncomplete?: boolean;
      guidelineKnowledgeSkipped?: boolean;
    };
    errorCode: string | null;
    errorMessage: string | null;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
  } | null;
};
