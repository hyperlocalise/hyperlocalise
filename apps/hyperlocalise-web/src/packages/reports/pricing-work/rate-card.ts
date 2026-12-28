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
} from "@/packages/reports/measuring-work/report-units";

/** What people are paid: a rate per language, step and unit. */
export type RateCard = { name: string; defaultBasis: RateBasis; lines: RateLine[] };

export type RateLine = {
  id: string;
  sourceLocale: string;
  targetLocale: string;
  step: ReportStep;
  basis: RateBasis;
  /** Whether the paid shares go by memory match band or by post-edit band. */
  pricing: RatePricing;
  rate: string;
  percentages: BandCounts;
};

export type RateCardsReport = { rateCards: RateCard[] };

/** What the rate card sheet saves. */
export type RateCardDraft = {
  name: string;
  defaultBasis: RateBasis;
  lines: Omit<RateLine, "id">[];
  /** Save as a new card; the name must not be taken. */
  create: boolean;
};
