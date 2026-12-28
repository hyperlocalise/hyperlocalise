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
import { reportsCostEstimate } from "@/packages/reports/pricing-work/pricing-work.fixture";

import type { TaskFigures } from "./task-figures";

/** The Release task's own report, priced by its own Standard 2026 card on translation. */
export const reportsTaskReport: TaskFigures = {
  task: {
    id: "job_release",
    kind: "translation",
    status: "waiting_for_review",
    projectId: "project_web",
    createdAt: "2026-10-14T09:00:00.000Z",
    targetLocales: ["de-DE", "ja-JP"],
  },
  unit: "words",
  step: "translation",
  words: {
    rows: [
      {
        targetLocale: "de-DE",
        step: "translation",
        bands: { "100": 1_200, new: 3_245 },
        total: 4_445,
        finished: 4_100,
      },
      {
        targetLocale: "ja-JP",
        step: "translation",
        bands: { "100": 1_200, new: 3_245 },
        total: 4_445,
        finished: 3_500,
      },
      {
        targetLocale: "de-DE",
        step: "review",
        bands: { new: 4_100 },
        total: 4_100,
        finished: 2_000,
      },
    ],
    totals: {
      translation: { source: 4_445, arrived: 8_890, arrivedDone: 7_600, uncounted: 0 },
      review: { source: 4_100, arrived: 4_100, arrivedDone: 2_000, uncounted: 0 },
    },
    postEditBands: {
      translation: { "100": 2_100, "85-94": 3_000, "50-74": 1_500, "": 1_000 },
      review: {},
    },
  },
  estimate: {
    ...reportsCostEstimate,
    rows: [
      {
        ...reportsCostEstimate.rows[0],
        pricedBy: ["task"],
        bands: { "100": 1_200, new: 3_245 },
        units: 4_445,
        weighted: 3_605,
        costUsd: "432.60000000",
      },
      {
        ...reportsCostEstimate.rows[1],
        targetLocale: "ja-JP",
        pricedBy: ["task"],
        bands: { "100": 1_200, new: 3_245 },
        units: 4_445,
      },
    ],
    totals: {
      ...reportsCostEstimate.totals,
      bands: { "100": 2_400, new: 6_490 },
      units: 8_890,
      weighted: 3_605,
      costUsd: "432.60000000",
      unpricedUnits: 4_445,
      tasks: 1,
      languages: 2,
    },
  },
  stillToCome: { amountUsd: "41.04000000", incomplete: true },
  time: {
    minutes: 450,
    people: 2,
    entries: [
      {
        id: "time_mina",
        person: "Mina Sato",
        step: "translation",
        targetLocale: "ja-JP",
        workDate: "2026-10-20T00:00:00.000Z",
        minutes: 150,
        note: "Checked UI length limits",
        own: true,
        canEdit: true,
      },
      {
        id: "time_lukas",
        person: "Lukas Brandt",
        step: "translation",
        targetLocale: "de-DE",
        workDate: "2026-10-16T00:00:00.000Z",
        minutes: 300,
        note: null,
        own: false,
        canEdit: true,
      },
    ],
  },
  canLogTime: true,
  pricing: [
    {
      step: "translation",
      rateCardName: "Standard 2026",
      pricedAt: "2026-10-14T09:00:00.000Z",
      estimatedMinutes: null,
      overrideUsd: null,
      locked: true,
    },
    {
      step: "review",
      rateCardName: null,
      pricedAt: null,
      estimatedMinutes: 240,
      overrideUsd: null,
      locked: false,
    },
  ],
  canSetPricing: true,
};

/** The task's report as a role that sees no money gets it: no cost, no pricing, own time only. */
export function memberTaskReport(): TaskFigures {
  return {
    ...reportsTaskReport,
    words: null,
    estimate: null,
    stillToCome: null,
    pricing: null,
    canSetPricing: false,
    time: {
      ...reportsTaskReport.time,
      entries: reportsTaskReport.time.entries
        .filter((entry) => entry.own)
        .map((entry) => ({ ...entry, canEdit: true })),
    },
  };
}
