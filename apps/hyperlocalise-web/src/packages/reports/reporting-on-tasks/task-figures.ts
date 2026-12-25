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
import type { BandCounts, PostEditBands } from "@/packages/reports/measuring-work/match-bands";
import type {
  ReportStep,
  ReportUnit,
  TaskAnalysisStatus,
} from "@/packages/reports/measuring-work/report-units";
import type { CostEstimate } from "@/packages/reports/pricing-work/cost-estimate";
import type { TaskStepPricing } from "@/packages/reports/pricing-work/task-pricing";
import type { TimeEntry } from "@/packages/reports/logging-time/time-entry";

/** One task's words, money, time and pricing, for its Report tab. */
export type TaskFigures = {
  task: ReportedTask;
  unit: ReportUnit;
  step: ReportStep;
  words: {
    rows: TaskWordRow[];
    totals: Record<ReportStep, TaskWordTotals>;
    /** People's finished units by step and post-edit band. */
    postEditBands: Record<ReportStep, PostEditBands>;
  } | null;
  estimate: CostEstimate | null;
  stillToCome: { amountUsd: string; incomplete: boolean } | null;
  time: { minutes: number; people: number; entries: TaskTimeEntry[] };
  canLogTime: boolean;
  pricing: TaskStepPricing[] | null;
  canSetPricing: boolean;
};

export type ReportedTask = {
  id: string;
  /** What the task is for, such as `proofread`. */
  kind: string;
  status: string;
  projectId: string | null;
  createdAt: string;
  targetLocales: string[];
};

export type TaskWordRow = {
  targetLocale: string;
  step: ReportStep;
  bands: BandCounts;
  total: number;
  finished: number;
};

export type TaskWordTotals = {
  source: number;
  arrived: number;
  arrivedDone: number;
  uncounted: number;
};

export type TaskTimeEntry = TimeEntry & {
  /** The person looking logged it themselves. */
  own: boolean;
  canEdit: boolean;
  person: string | null;
  step: string;
  targetLocale: string;
};

/** How far counting the task's strings for one step has got. */
export type TaskAnalysisState = {
  step: ReportStep;
  status: TaskAnalysisStatus;
  incomplete: boolean;
  strings: number | null;
};
