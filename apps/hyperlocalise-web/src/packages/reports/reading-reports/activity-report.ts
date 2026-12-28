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
import type { ReportPeriod } from "@/packages/reports/measuring-work/report-period";
import type {
  ReportStep,
  ReportUnit,
  TaskRunStage,
  TaskStep,
} from "@/packages/reports/measuring-work/report-units";

/** What Activity shows: words finished and by whom, against the period before. */
export type ActivityReport = {
  series: ({ start: string } & ReportSourceCounts)[];
  byLanguage: { targetLocale: string; units: number }[];
  current: ActivityTotals;
  previous: ActivityTotals;
  period: ReportPeriod;
  unit: ReportUnit;
  step: ReportStep;
};

export type ActivityTotals = {
  source: number;
  arrived: number;
  arrivedDone: number;
  abandoned: number;
  finished: number;
  reviewed: number;
  uncounted: number;
  finishedByPerson: number;
  finishedUnchanged: number;
  finishedBySource: ReportSourceCounts;
};

/** Units by where their finished text came from. */
export type ReportSourceCounts = {
  import: number;
  memory: number;
  ai: number;
  person: number;
  unknown: number;
};

/** Time people logged by step, and the time tasks and automations ran. */
export type StepTimesReport = {
  period: ReportPeriod;
  logged: { taskStep: TaskStep; minutes: number; people: number }[];
  automated: AutomatedTime;
};

export type AutomatedTime = {
  workflowSteps: { nodeType: string; milliseconds: number; runs: number }[];
  taskRuns: {
    milliseconds: number;
    runs: number;
    stages: { stage: TaskRunStage; milliseconds: number }[];
  };
};
