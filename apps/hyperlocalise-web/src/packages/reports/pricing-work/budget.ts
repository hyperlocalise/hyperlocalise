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
/** One project's all-time budget and how much of it is spent and still to come. */
export type BudgetRow = {
  projectId: string;
  projectName: string;
  budgetUsd: string;
  rateCardName: string | null;
  spentUsd: string;
  stillToComeUsd: string;
  forecastUsd: string;
  remainingUsd: string;
  status: BudgetStatus;
  incomplete: boolean;
  unpriced: number;
  pendingAi: number;
};

export type BudgetStatus = "on_track" | "over_80" | "forecast_over" | "over_budget";

/** What Set budget saves; the amount is in US dollars, as text. */
export type BudgetDraft = { projectId: string; budget: string; rateCardName: string | null };
