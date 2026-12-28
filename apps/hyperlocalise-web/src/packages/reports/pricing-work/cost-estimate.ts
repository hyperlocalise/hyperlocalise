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
import type {
  RateBasis,
  RatePricing,
  ReportStep,
  ReportUnit,
} from "@/packages/reports/measuring-work/report-units";

/** What chosen tasks, or a whole project, would cost at the rates that apply to them. */
export type CostEstimate = {
  rateCardName: string | null;
  pricingOrder: string;
  rows: CostEstimateRow[];
  fixedFees: { jobId: string; amountUsd: string; step: ReportStep; jobTitle: string }[];
  fixedFeesLeftOut: number;
  totals: CostEstimateTotals;
};

export type CostEstimateRow = {
  targetLocale: string;
  step: ReportStep;
  pricing: Pricing;
  pricedBy: PricedBy[];
  rateCardName: string | null;
  rateId: string | null;
  basis: RateBasis | null;
  rate: string | null;
  percentages: BandCounts | null;
  /** How the rate line's shares apply; estimates still use memory bands. */
  ratePricing: RatePricing | null;
  bands: BandCounts;
  units: number;
  weighted: number | null;
  costUsd: string | null;
  unestimated: boolean;
  uncounted: number;
};

export type CostEstimateTotals = {
  bands: BandCounts;
  units: number;
  weighted: number | null;
  weightedBasis: RateBasis | null;
  costUsd: string;
  unpricedUnits: number;
  uncounted: number;
  unavailableUnits: number;
  memorySavings: number | null;
  tasks: number;
  languages: number;
  incomplete: boolean;
};

/** How a language and step is priced: by a rate line, a task's fixed fee, or not at all. */
export type Pricing = "rate" | "fixed" | "none";

/** Which card priced a line: the task's own, its project budget's, or the one chosen on the page. */
export type PricedBy = "task" | "budget" | "chosen";

/** An estimate with what its quantities count. */
export type CostEstimateReport = CostEstimate & { unit: ReportUnit };
