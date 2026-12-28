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
import type { ReportStep } from "@/packages/reports/measuring-work/report-units";

/** One step's own pricing on a task: its rate card, time estimate and fixed fee. */
export type TaskStepPricing = {
  step: ReportStep;
  rateCardName: string | null;
  pricedAt: string | null;
  estimatedMinutes: number | null;
  overrideUsd: string | null;
  locked: boolean;
};

/** What the task pricing dialog saves for one step. */
export type TaskPricingDraft = Pick<
  TaskStepPricing,
  "step" | "rateCardName" | "estimatedMinutes" | "overrideUsd"
>;
