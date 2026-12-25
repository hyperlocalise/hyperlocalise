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
import type { ReportStep, TaskStep } from "@/packages/reports/measuring-work/report-units";

import type { AutomatedTime } from "./activity-report";

/** What Time shows: the time people logged, by task and step. */
export type TimeReport = {
  period: ReportPeriod;
  logged: {
    rows: LoggedTimeRow[];
    rowCount: number;
    page: number;
    pageSize: number;
    totals: { minutes: number; people: number; tasks: number };
    previousMinutes: number;
  };
  /** Null for members who see only their own time. */
  automated: AutomatedTime | null;
};

export type LoggedTimeRow = {
  jobId: string;
  jobTitle: string | null;
  projectId: string;
  taskStep: TaskStep;
  step: ReportStep;
  targetLocale: string;
  minutes: number;
  people: number;
};
