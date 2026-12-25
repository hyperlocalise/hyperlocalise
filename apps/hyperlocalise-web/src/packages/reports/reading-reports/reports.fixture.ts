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
import { reportsPeriod } from "@/packages/reports/filtering-reports/report-settings.fixture";

import type {
  ActivityReport,
  ActivityTotals,
  AutomatedTime,
  StepTimesReport,
} from "./activity-report";
import type { AiUsageReport, AiUsageTotals } from "./ai-usage-report";
import type { ContributorsReport } from "./contributors-report";
import type { CostsReport } from "./costs-report";
import type { TimeReport } from "./time-report";
import type { WordCountsReport, WordSeriesReport } from "./word-counts-report";

type FinishedSeriesPoint = ActivityReport["series"][number];
type StepTime = StepTimesReport["logged"][number];
type LoggedTime = TimeReport["logged"];
/** The word counts and their chart without the query they echo, which the handlers add. */
type WordCounts = Omit<WordCountsReport, "period" | "unit" | "step" | "mode" | "groupBy">;
export type WordCountSeries = Omit<WordSeriesReport, "period" | "unit" | "step" | "mode">;
type AiUsage = AiUsageReport;

const current: ActivityTotals = {
  source: 48_210,
  arrived: 412_900,
  arrivedDone: 355_094,
  abandoned: 1_200,
  finished: 389_450,
  reviewed: 159_675,
  uncounted: 0,
  finishedByPerson: 72_400,
  finishedUnchanged: 31_900,
  finishedBySource: { memory: 101_200, ai: 198_350, person: 72_400, import: 0, unknown: 0 },
};
const previous: ActivityTotals = {
  source: 43_045,
  arrived: 378_807,
  arrivedDone: 310_620,
  abandoned: 0,
  finished: 330_042,
  reviewed: 145_216,
  uncounted: 0,
  finishedByPerson: 61_300,
  finishedUnchanged: 24_520,
  finishedBySource: { memory: 94_900, ai: 173_842, person: 61_300, import: 0, unknown: 0 },
};

export const reportsActivity = {
  period: reportsPeriod,
  unit: "words" as const,
  step: "translation" as const,
  current,
  previous,
  series: Array.from({ length: 28 }, (_, index): FinishedSeriesPoint => ({
    start: new Date(Date.parse(`${reportsPeriod.from}T00:00:00Z`) + index * 86_400_000)
      .toISOString()
      .slice(0, 10),
    memory: 3_100 + ((index * 149) % 1_200),
    ai: 6_700 + ((index * 613) % 3_000),
    person: 1_400 + ((index * 271) % 1_900),
    import: 0,
    unknown: 0,
  })),
  byLanguage: [
    { targetLocale: "de-DE", units: 98_420 },
    { targetLocale: "ja-JP", units: 48_150 },
    { targetLocale: "fr-FR", units: 39_270 },
  ],
};

export const reportsStepTimes: {
  period: typeof reportsPeriod;
  logged: StepTime[];
  automated: AutomatedTime;
} = {
  period: reportsPeriod,
  logged: [
    { taskStep: "translate", minutes: 2_490, people: 5 },
    { taskStep: "post_edit", minutes: 900, people: 2 },
    { taskStep: "proofread", minutes: 480, people: 3 },
  ],
  automated: {
    workflowSteps: [{ nodeType: "action.http", milliseconds: 1_260_000, runs: 980 }],
    taskRuns: {
      milliseconds: 22_320_000,
      runs: 212,
      stages: [
        { stage: "preparing", milliseconds: 1_800_000 },
        { stage: "reusing_memory", milliseconds: 300_000 },
        { stage: "translating", milliseconds: 18_000_000 },
        { stage: "finishing", milliseconds: 1_500_000 },
        { stage: "other", milliseconds: 720_000 },
      ],
    },
  },
};

const aiTotals = (
  calls: number,
  inputTokens: number,
  outputTokens: number,
  more: Partial<AiUsageTotals> = {},
): AiUsageTotals => ({
  calls,
  inputTokens,
  outputTokens,
  cacheAndReasoningTokens: 0,
  characters: 0,
  images: 0,
  videos: 0,
  chargeUsd: "0.00000000",
  unrecordedCharges: 0,
  ownKeyCalls: 0,
  ...more,
});

export const reportsAiUsage: AiUsage = {
  period: reportsPeriod,
  groupBy: "area",
  thenBy: "model",
  totals: aiTotals(2_400, 19_800_000, 4_200_000, {
    images: 84,
    videos: 6,
    chargeUsd: "41.25000000",
    unrecordedCharges: 3,
    ownKeyCalls: 260,
  }),
  previous: aiTotals(2_050, 17_100_000, 3_600_000, { images: 70, chargeUsd: "36.10000000" }),
  rows: [
    {
      key: "translation",
      label: null,
      ...aiTotals(2_140, 18_400_000, 3_900_000, {
        chargeUsd: "38.40000000",
        unrecordedCharges: 3,
      }),
      children: [
        {
          key: "openai/gpt-6-luna",
          label: null,
          ...aiTotals(2_140, 18_400_000, 3_900_000, {
            chargeUsd: "38.40000000",
            unrecordedCharges: 3,
          }),
        },
      ],
    },
    {
      key: "assistants_and_chat",
      label: null,
      ...aiTotals(260, 1_400_000, 300_000, { ownKeyCalls: 260 }),
      children: [
        {
          key: "anthropic/claude-haiku-4.5",
          label: null,
          ...aiTotals(260, 1_400_000, 300_000, { ownKeyCalls: 260 }),
        },
      ],
    },
    {
      key: "images_and_video",
      label: null,
      ...aiTotals(0, 0, 0, { images: 84, videos: 6, chargeUsd: "2.85000000" }),
      children: [
        {
          key: "google/imagen-5",
          label: null,
          ...aiTotals(0, 0, 0, { images: 84, videos: 6, chargeUsd: "2.85000000" }),
        },
      ],
    },
  ],
  totalGroups: 3,
  page: 1,
  pageSize: 50,
  series: {
    groups: [
      { key: "translation", label: null, other: false },
      { key: "assistants_and_chat", label: null, other: false },
    ],
    points: Array.from({ length: 28 }, (_, index) => ({
      start: new Date(Date.parse(`${reportsPeriod.from}T00:00:00Z`) + index * 86_400_000)
        .toISOString()
        .slice(0, 10),
      calls: [70 + ((index * 13) % 20), 8 + (index % 5)],
      tokens: [650_000 + ((index * 61_300) % 200_000), 45_000 + ((index * 7_100) % 20_000)],
      characters: [0, 0],
      chargeUsd: [1.2 + ((index * 17) % 30) / 100, 0],
    })),
  },
  automationName: null,
  memberName: null,
  threadTitle: null,
};

const laraTotals = aiTotals(320, 0, 0, { characters: 2_600_000, chargeUsd: "9.10000000" });
const llmTotals = aiTotals(140, 1_200_000, 380_000, { chargeUsd: "3.40000000" });

/** AI usage by model where Lara translated most of the text. */
export const reportsLaraAiUsage: AiUsage = {
  ...reportsAiUsage,
  groupBy: "model",
  thenBy: null,
  totals: aiTotals(460, 1_200_000, 380_000, { characters: 2_600_000, chargeUsd: "12.50000000" }),
  previous: aiTotals(410, 1_100_000, 350_000, { characters: 2_100_000, chargeUsd: "11.00000000" }),
  rows: [
    { key: "lara/lara", label: null, ...laraTotals, children: [] },
    { key: "openai/gpt-6-luna", label: null, ...llmTotals, children: [] },
  ],
  totalGroups: 2,
  series: {
    groups: [
      { key: "lara/lara", label: null, other: false },
      { key: "openai/gpt-6-luna", label: null, other: false },
    ],
    points: reportsAiUsage.series.points.map(({ start }, index) => ({
      start,
      calls: [10 + (index % 4), 5],
      tokens: [0, 55_000 + ((index * 3_100) % 9_000)],
      characters: [80_000 + ((index * 7_300) % 25_000), 0],
      chargeUsd: [0.3, 0.12],
    })),
  },
};

/** The volume chart's series by project and week: two projects, nothing past the fifth. */
export const reportsWordCountSeries: WordCountSeries = {
  split: "project",
  per: "week",
  groups: [
    { key: "project_help", name: "Help centre", other: false },
    { key: "project_web", name: "Web app", other: false },
  ],
  points: [
    { start: "2026-09-21", units: [3_000, 1_000] },
    { start: "2026-09-28", units: [9_000, 5_000] },
    { start: "2026-10-05", units: [10_870, 4_420] },
    { start: "2026-10-12", units: [9_000, 4_000] },
    { start: "2026-10-19", units: [8_000, 4_000] },
  ],
};

export function createReportsWordCounts(
  overrides: Partial<WordCounts & { series: WordCountSeries | null }> = {},
): WordCounts & { period: typeof reportsPeriod; series: WordCountSeries | null } {
  return {
    period: reportsPeriod,
    series: null,
    rows: [
      {
        week: null,
        projectId: "project_web",
        projectName: "Web app",
        jobId: null,
        jobTitle: null,
        taskStep: null,
        targetLocale: "de-DE",
        bands: { "100": 4_000, new: 14_420 },
        total: 18_420,
      },
      {
        week: null,
        projectId: "project_help",
        projectName: "Help centre",
        jobId: null,
        jobTitle: null,
        taskStep: null,
        targetLocale: "fr-FR",
        bands: { repetition: 2_000, new: 37_870 },
        total: 39_870,
      },
    ],
    bandTotals: { repetition: 2_000, "100": 4_000, new: 52_290 },
    total: 58_290,
    uncounted: 0,
    groupCount: 2,
    page: 1,
    pageSize: 2,
    ...overrides,
  };
}

/** The volume chart's series by match band tier, per week. */
export const reportsBandSeries: WordCountSeries = {
  split: "band",
  per: "week",
  groups: [
    { key: "exact", name: null, other: false },
    { key: "fuzzy", name: null, other: false },
    { key: "new", name: null, other: false },
  ],
  points: reportsWordCountSeries.points.map((point) => ({
    start: point.start,
    units: [point.units[0] / 4, point.units[1] / 2, point.units[0] / 2],
  })),
};

/** The volume chart's answer, as the page's own endpoint gives it. */
export function createReportsWordSeries(series: WordCountSeries = reportsWordCountSeries) {
  return {
    period: reportsPeriod,
    unit: "words" as const,
    step: "translation" as const,
    mode: "arrived" as const,
    ...series,
  };
}

/** Word counts grouped by week: the two projects over the last two weeks in the table. */
export function createReportsWeeklyWordCounts() {
  const base = createReportsWordCounts();
  return createReportsWordCounts({
    rows: base.rows.flatMap((row) => [
      { ...row, week: "2026-10-12", bands: { new: 100 }, total: 100 },
      { ...row, week: "2026-10-19" },
    ]),
    groupCount: 2,
    pageSize: 2,
  });
}

/** Word counts grouped by task, one row per task and language. */
export function createReportsTaskWordCounts() {
  return createReportsWordCounts({
    rows: [
      {
        week: null,
        projectId: "project_help",
        projectName: "Help centre",
        jobId: "job_billing",
        jobTitle: "Help centre: billing articles",
        taskStep: null,
        targetLocale: "fr-FR",
        bands: { repetition: 2_000, new: 18_980 },
        total: 20_980,
      },
      {
        week: null,
        projectId: "project_web",
        projectName: "Web app",
        jobId: null,
        jobTitle: null,
        taskStep: null,
        targetLocale: "de-DE",
        bands: { new: 1_200 },
        total: 1_200,
      },
    ],
    bandTotals: { repetition: 2_000, new: 20_180 },
    total: 22_180,
    groupCount: 2,
    pageSize: 50,
  });
}

export const reportsLoggedTime: {
  period: typeof reportsPeriod;
  logged: LoggedTime;
  automated: AutomatedTime;
} = {
  period: reportsPeriod,
  logged: {
    rows: [
      {
        jobId: "job_release",
        jobTitle: "Release 4.2 strings",
        projectId: "project_web",
        taskStep: "translate",
        step: "translation",
        targetLocale: "ja-JP",
        minutes: 555,
        people: 1,
      },
    ],
    rowCount: 1,
    page: 1,
    pageSize: 50,
    totals: { minutes: 3_870, people: 7, tasks: 18 },
    previousMinutes: 4_200,
  },
  automated: reportsStepTimes.automated,
};

export const reportsCosts: CostsReport = {
  period: reportsPeriod,
  rows: [
    {
      projectId: "project_web",
      projectName: "Web app",
      peopleUsd: "3410.00000000",
      aiUsd: "612.40000000",
      aiOnTasksUsd: "540.40000000",
      aiOutsideTasksUsd: "72.00000000",
      totalUsd: "4022.40000000",
    },
  ],
  outsideProjects: {
    aiUsd: "18.20000000",
    aiOnTasksUsd: "0.00000000",
    aiOutsideTasksUsd: "18.20000000",
  },
  totals: {
    peopleUsd: "3410.00000000",
    aiUsd: "630.60000000",
    aiOnTasksUsd: "540.40000000",
    aiOutsideTasksUsd: "90.20000000",
    totalUsd: "4040.60000000",
  },
  previousTotalUsd: "3800.00000000",
  unpriced: 0,
  pendingAi: 0,
};

export const reportsContributors: ContributorsReport = {
  period: reportsPeriod,
  unit: "words",
  step: "translation",
  financial: true,
  rows: [
    {
      userId: "0f4c1b7a-6c1e-4a52-8d3a-7b9e5f2c4d01",
      person: "Mina Park",
      finished: 6_200,
      unchanged: 2_100,
      bands: { "100": 1_200, new: 5_000 },
      postEditBands: { "100": 2_100, "85-94": 3_000, "50-74": 1_100 },
      languages: ["de-DE", "ja-JP"],
      minutes: 240,
      spentUsd: "512.40000000",
      unpriced: 0,
    },
    {
      userId: "5b0d8a3e-2f64-4f0b-9a43-1c7e2d9f6b02",
      person: "Tom Weber",
      finished: 1_400,
      unchanged: 0,
      bands: { new: 1_400 },
      postEditBands: { "": 1_000, new: 400 },
      languages: ["de-DE"],
      minutes: 90,
      spentUsd: "168.00000000",
      unpriced: 3,
    },
  ],
  totals: {
    finished: 7_600,
    unchanged: 2_100,
    bands: { "100": 1_200, new: 6_400 },
    postEditBands: { "100": 2_100, "85-94": 3_000, "50-74": 1_100, new: 400, "": 1_000 },
    minutes: 330,
    people: 2,
    spentUsd: "680.40000000",
    unpriced: 3,
  },
};
