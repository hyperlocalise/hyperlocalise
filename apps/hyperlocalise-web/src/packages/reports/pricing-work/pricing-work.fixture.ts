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
import type { BudgetRow } from "./budget";
import type { CostEstimate } from "./cost-estimate";
import type { RateCard } from "./rate-card";

export const reportsCostEstimate: CostEstimate = {
  rateCardName: "Standard 2026",
  pricingOrder: "task's rate card, then the project budget's rate card, then the chosen card",
  rows: [
    {
      targetLocale: "de-DE",
      step: "translation",
      pricing: "rate",
      // The Web app budget's card.
      pricedBy: ["budget"],
      rateCardName: "Standard 2026",
      rateId: "rate_de",
      basis: "word",
      rate: "0.12000000",
      percentages: { "100": 30 },
      ratePricing: "memory_match",
      bands: { "100": 4_000, new: 10_120 },
      units: 14_120,
      weighted: 11_320,
      costUsd: "1358.40000000",
      unestimated: false,
      uncounted: 0,
    },
    {
      // Help centre's task: its budget has no card, and the chosen card has no fr-FR rate.
      targetLocale: "fr-FR",
      step: "translation",
      pricing: "none",
      pricedBy: ["chosen"],
      rateCardName: "Standard 2026",
      rateId: null,
      basis: null,
      rate: null,
      percentages: null,
      ratePricing: null,
      bands: { new: 8_270 },
      units: 8_270,
      weighted: null,
      costUsd: null,
      unestimated: false,
      uncounted: 0,
    },
  ],
  fixedFees: [],
  fixedFeesLeftOut: 0,
  totals: {
    bands: { "100": 4_000, new: 18_390 },
    units: 22_390,
    weighted: 11_320,
    weightedBasis: "word",
    costUsd: "1358.40000000",
    unpricedUnits: 8_270,
    uncounted: 0,
    unavailableUnits: 0,
    memorySavings: 0.2,
    tasks: 2,
    languages: 2,
    incomplete: true,
  },
};

export const reportsBudgets: BudgetRow[] = [
  {
    projectId: "project_web",
    projectName: "Web app",
    budgetUsd: "20000.00000000",
    rateCardName: "Standard 2026",
    spentUsd: "12480.00000000",
    stillToComeUsd: "3260.00000000",
    forecastUsd: "15740.00000000",
    remainingUsd: "7520.00000000",
    status: "on_track",
    incomplete: false,
    unpriced: 0,
    pendingAi: 0,
  },
  {
    projectId: "project_help",
    projectName: "Help centre",
    budgetUsd: "5000.00000000",
    rateCardName: null,
    spentUsd: "4880.00000000",
    stillToComeUsd: "900.00000000",
    forecastUsd: "5780.00000000",
    remainingUsd: "120.00000000",
    status: "forecast_over",
    incomplete: true,
    unpriced: 0,
    pendingAi: 0,
  },
];

export const reportsRateCards: RateCard[] = [
  {
    name: "Standard 2026",
    defaultBasis: "word",
    lines: [
      {
        id: "rate_de",
        sourceLocale: "en",
        targetLocale: "de-DE",
        step: "translation",
        basis: "word",
        pricing: "memory_match",
        rate: "0.12000000",
        percentages: { "100": 30, repetition: 20 },
      },
      {
        id: "rate_review",
        sourceLocale: "en",
        targetLocale: "de-DE",
        step: "review",
        basis: "hour",
        pricing: "memory_match",
        rate: "45.00000000",
        percentages: {},
      },
    ],
  },
  { name: "Agency B", defaultBasis: "character", lines: [] },
];
