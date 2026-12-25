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
import type { ReportPeriod } from "@/packages/reports/measuring-work/report-period";
import type { ReportStep, ReportUnit } from "@/packages/reports/measuring-work/report-units";

/** What Contributors shows: each person's finished work, time and cost. */
export type ContributorsReport = {
  period: ReportPeriod;
  unit: ReportUnit;
  /** "" when both steps are counted. */
  step: ReportStep | "";
  /** Every member's work and money, or only the viewer's own work. */
  financial: boolean;
  rows: ContributorRow[];
  totals: {
    finished: number;
    unchanged: number;
    bands: BandCounts;
    postEditBands: PostEditBands;
    minutes: number;
    people: number;
    spentUsd: string | null;
    unpriced: number;
  };
};

export type ContributorRow = {
  userId: string;
  /** Null for a member since removed. */
  person: string | null;
  finished: number;
  unchanged: number;
  bands: BandCounts;
  postEditBands: PostEditBands;
  languages: string[];
  minutes: number;
  /** Null for roles that cannot see what work costs. */
  spentUsd: string | null;
  unpriced: number;
};
