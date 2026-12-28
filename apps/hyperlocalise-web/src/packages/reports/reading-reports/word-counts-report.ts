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
import type { BandCounts } from "@/packages/reports/measuring-work/match-bands";
import type { ReportPeriod } from "@/packages/reports/measuring-work/report-period";
import type {
  ReportStep,
  ReportUnit,
  WordCountInterval,
  WordCountSplit,
  WordTaskStep,
} from "@/packages/reports/measuring-work/report-units";

/** What Word counts' table shows: units by match band, grouped as chosen. */
export type WordCountsReport = {
  rows: WordCountRow[];
  bandTotals: BandCounts;
  total: number;
  uncounted: number;
  groupCount: number;
  page: number;
  pageSize: number;
  period: ReportPeriod;
  unit: ReportUnit;
  step: ReportStep;
  mode: "arrived" | "finished";
  groupBy: "project" | "week" | "task" | "language" | "task_step";
};

export type WordCountRow = {
  week: string | null;
  projectId: string | null;
  projectName: string | null;
  jobId: string | null;
  jobTitle: string | null;
  taskStep: WordTaskStep | null;
  targetLocale: string;
  bands: BandCounts;
  total: number;
};

/** What its volume chart shows: units each day, week or month, split as chosen. */
export type WordSeriesReport = {
  split: WordCountSplit;
  per: WordCountInterval;
  groups: { key: string | null; name: string | null; other: boolean }[];
  points: { start: string; units: number[] }[];
  period: ReportPeriod;
  unit: ReportUnit;
  step: ReportStep;
  mode: "arrived" | "finished";
};
