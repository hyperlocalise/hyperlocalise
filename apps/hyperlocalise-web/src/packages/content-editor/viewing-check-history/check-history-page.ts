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

/** What started a scan. */
export type QaRunSource = "manual" | "scheduled" | "workflow" | "agent";

type QaSaveCheckFailure = { id: string; status: "fail" | "warn" };

/** The checks that ran when a translation was saved. */
export type QaSaveCheck = {
  checkedBy?: "server" | "job";
  failed: QaSaveCheckFailure[];
  editorReported?: QaSaveCheckFailure[];
  overridden?: boolean;
};

/** A finding one scan left on the string. Matches `qaSegmentHistoryFinding` in go-svc. */
export type QaSegmentHistoryFinding = {
  id: string;
  checkType: string;
  severity: "error" | "warning";
  status: "open" | "ignored" | "resolved";
  message: string;
  origin: "automatic" | "estimator" | "reviewer";
  targetText: string;
  ignoreReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  mqmDimension: string | null;
  mqmSubcategory: string | null;
  mqmSeverity: string | null;
};

export type QaSegmentHistoryCoverage = "issues" | "passed" | "not_checked";
export type QaSegmentHistoryNotCheckedReason = "out_of_scope" | "could_not_check" | "not_created";

/** One published scan as it saw the string. Matches `qaSegmentHistoryRun` in go-svc. */
export type QaSegmentHistoryRun = {
  id: string;
  source: QaRunSource;
  sourceRef: string | null;
  startedAt: string;
  completedAt: string | null;
  coverage: QaSegmentHistoryCoverage;
  notCheckedReason: QaSegmentHistoryNotCheckedReason | null;
  findings: QaSegmentHistoryFinding[];
};

/** One revision of the translation. Matches `qaSegmentHistoryRevision` in go-svc. */
export type QaSegmentHistoryRevision = {
  id: string;
  text: string;
  status: string;
  provenance: "manual" | "translation_job" | "agent" | "import";
  origin: string;
  actorKind: string;
  actor: string | null;
  jobId: string | null;
  createdAt: string;
  qaCheck: QaSaveCheck | null;
};

export type QaSegmentHistoryPage = {
  translationKeyId: string;
  targetLocale: string;
  runs: QaSegmentHistoryRun[];
  revisions: QaSegmentHistoryRevision[];
  nextCursor: string | null;
  /** There are older versions that the plan doesn't show. */
  olderHidden?: boolean;
};
