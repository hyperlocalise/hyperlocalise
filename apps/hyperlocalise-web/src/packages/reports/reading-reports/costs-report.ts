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

/** What Costs shows: money spent on people and AI, by project. */
export type CostsReport = {
  rows: CostRow[];
  outsideProjects: { aiUsd: string; aiOnTasksUsd: string; aiOutsideTasksUsd: string } | null;
  totals: Omit<CostRow, "projectId" | "projectName">;
  previousTotalUsd: string;
  unpriced: number;
  pendingAi: number;
  period: ReportPeriod;
};

export type CostRow = {
  projectId: string;
  projectName: string;
  peopleUsd: string;
  aiUsd: string | null;
  aiOnTasksUsd: string | null;
  aiOutsideTasksUsd: string | null;
  totalUsd: string;
};
