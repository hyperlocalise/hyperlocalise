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
  qaLatestRunId,
  qaOlderRunId,
  qaWebsiteProjectId,
} from "@/packages/qa/reviewing-findings/qa-findings.fixture";

import type { ProjectQaReport, WorkspaceQaReportRow } from "./qa-report";

const emptySummary = {
  byCheckType: {},
  bySeverity: {},
  byLocale: {},
};

export function createQaReport(
  overrides: Partial<ProjectQaReport> & Pick<ProjectQaReport, "id" | "projectId" | "status">,
): ProjectQaReport {
  return {
    trigger: "manual",
    segmentCount: 0,
    findingCount: 0,
    errorCount: 0,
    warningCount: 0,
    summary: emptySummary,
    errorCode: null,
    errorMessage: null,
    startedAt: "2026-10-01T08:00:00.000Z",
    completedAt: overrides.status === "succeeded" ? "2026-10-01T08:04:00.000Z" : null,
    createdAt: "2026-10-01T08:00:00.000Z",
    ...overrides,
  };
}

export const qaWebsiteReport = createQaReport({
  id: qaLatestRunId,
  projectId: qaWebsiteProjectId,
  status: "succeeded",
  segmentCount: 128,
  findingCount: 5,
  errorCount: 2,
  warningCount: 3,
  summary: {
    byCheckType: {
      placeholder_mismatch: 1,
      glossary_violation: 1,
      spelling: 1,
      format: 1,
      same_as_source: 1,
    },
    bySeverity: { error: 2, warning: 3 },
    byLocale: { "de-DE": 3, "fr-FR": 2 },
    checkVersion: 2,
  },
  completedAt: "2026-10-01T08:04:00.000Z",
});

export const qaOlderReport = createQaReport({
  id: qaOlderRunId,
  projectId: qaWebsiteProjectId,
  trigger: "scheduled",
  status: "succeeded",
  segmentCount: 120,
  findingCount: 1,
  errorCount: 1,
  warningCount: 0,
  summary: {
    byCheckType: { not_localized: 1 },
    bySeverity: { error: 1 },
    byLocale: { "de-DE": 1 },
    checkVersion: 2,
  },
  startedAt: "2026-09-24T08:00:00.000Z",
  completedAt: "2026-09-24T08:03:00.000Z",
  createdAt: "2026-09-24T08:00:00.000Z",
});

export const qaRunningReport = createQaReport({
  id: "run_mobile",
  projectId: "project_mobile",
  status: "running",
  segmentCount: 40,
  startedAt: "2026-10-02T01:00:00.000Z",
  createdAt: "2026-10-02T01:00:00.000Z",
});

export const qaFailedReport = createQaReport({
  id: "run_release",
  projectId: "project_release",
  status: "failed",
  errorCode: "qa_scan_processing_failed",
  errorMessage: "private source text must not appear in the UI",
  startedAt: "2026-10-01T02:00:00.000Z",
  completedAt: "2026-10-01T02:01:00.000Z",
  createdAt: "2026-10-01T02:00:00.000Z",
});

export const qaCleanReport = createQaReport({
  id: "run_clean",
  projectId: qaWebsiteProjectId,
  status: "succeeded",
  segmentCount: 64,
  summary: {
    byCheckType: {},
    bySeverity: {},
    byLocale: { "de-DE": 0 },
    checkVersion: 2,
  },
});

export const qaPartialReport = createQaReport({
  id: "run_partial",
  projectId: qaWebsiteProjectId,
  status: "succeeded",
  segmentCount: 64,
  summary: {
    byCheckType: {},
    bySeverity: {},
    byLocale: { "de-DE": 0 },
    skippedChecksByLocale: { "de-DE": ["spelling"] },
  },
});

export const qaGuidelineHaltedReport = createQaReport({
  id: "run_guideline_halted",
  projectId: qaWebsiteProjectId,
  status: "succeeded",
  segmentCount: 64,
  findingCount: 1,
  warningCount: 1,
  summary: {
    byCheckType: { guideline: 1 },
    bySeverity: { warning: 1 },
    byLocale: { "fr-FR": 1 },
    checkVersion: 2,
    guidelineCheckHaltCode: "guideline_check_limit_reached",
  },
});

export const qaWorkspaceReports: WorkspaceQaReportRow[] = [
  {
    projectId: qaWebsiteProjectId,
    projectName: "Website localization",
    cadence: "daily",
    lastRunAt: qaWebsiteReport.completedAt,
    lastSuccessfulAt: qaWebsiteReport.completedAt,
    report: qaWebsiteReport,
  },
  {
    projectId: "project_mobile",
    projectName: "Mobile app",
    cadence: "off",
    lastRunAt: null,
    lastSuccessfulAt: null,
    report: qaRunningReport,
  },
  {
    projectId: "project_help",
    projectName: "Help center",
    cadence: "off",
    lastRunAt: null,
    lastSuccessfulAt: null,
    report: null,
  },
  {
    projectId: "project_release",
    projectName: "Release notes",
    cadence: "daily",
    lastRunAt: qaFailedReport.createdAt,
    lastSuccessfulAt: "2026-09-30T05:00:00.000Z",
    report: qaFailedReport,
  },
];

/** A scan scored with MQM: one AI-marked critical error, a reviewer note and a reclassified check. */
export const qaMqmReport = createQaReport({
  id: qaLatestRunId,
  projectId: qaWebsiteProjectId,
  status: "succeeded",
  segmentCount: 128,
  findingCount: 3,
  errorCount: 1,
  warningCount: 2,
  summary: {
    byCheckType: { quality_estimate: 1, glossary_violation: 1, reviewer_annotation: 1 },
    bySeverity: { error: 1, warning: 2 },
    byLocale: { "de-DE": 3 },
    checkVersion: 2,
    quality: {
      model: "mqm",
      version: 2,
      threshold: 95,
      score: 89.71,
      passed: false,
      wordCount: 272,
      penaltyPoints: 28,
      criticalCount: 1,
      byLocale: {
        "de-DE": {
          score: 89.71,
          passed: false,
          wordCount: 272,
          penaltyPoints: 28,
          criticalCount: 1,
        },
      },
      penaltyByDimension: { accuracy: 25, terminology: 3 },
      errorsByDimension: { accuracy: 1, terminology: 1, style: 1 },
      errorsBySeverity: { critical: 1, minor: 1, neutral: 1 },
    },
    estimation: {
      segmentCount: 128,
      estimatedCount: 128,
      averageScore: 87.4,
      belowThresholdCount: 12,
      threshold: 70,
      domain: "general",
      byLocale: {
        "de-DE": {
          segmentCount: 128,
          estimatedCount: 128,
          averageScore: 87.4,
          belowThresholdCount: 12,
        },
      },
    },
  },
  completedAt: "2026-10-01T08:04:00.000Z",
});
