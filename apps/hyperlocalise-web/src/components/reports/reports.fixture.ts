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
import type { SavedViewRecord } from "@/lib/go-svc/go-svc-saved-view-api";
import { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type {
  ActivityReport,
  ActivityTotals,
  AiUsageReport,
  AiUsageTotals,
  AutomatedTime,
  BudgetRow,
  CostEstimate,
  ContributorsReport,
  CostsReport,
  RateCard,
  ReportEmail,
  ReportSettings,
  StepTimesReport,
  TaskReport,
  TimeReport,
  WordCountsReport,
  WordSeriesReport,
} from "@/lib/go-svc/go-svc-reports-api";
import { resolvePeriod } from "@/lib/reporting/report-period";

type FinishedSeriesPoint = ActivityReport["series"][number];
type StepTime = StepTimesReport["logged"][number];
type LoggedTime = TimeReport["logged"];
/** The word counts and their chart without the query they echo, which the handlers add. */
type WordCounts = Omit<WordCountsReport, "period" | "unit" | "step" | "mode" | "groupBy">;
export type WordCountSeries = Omit<WordSeriesReport, "period" | "unit" | "step" | "mode">;
type AiUsage = AiUsageReport;

/** Sample Reports data for component tests, Storybook and its MSW handlers. */

export const reportsOrganizationSlug = "acme";
export const reportsToday = "2026-10-21";

export const reportsPeriod = resolvePeriod({ today: reportsToday, startedDay: "2026-03-03" });

function defaultReportsSettings(): ReportSettings {
  return {
    projects: [
      { id: "project_web", name: "Web app", sourceLocale: "en", targetLocales: ["de-DE", "ja-JP"] },
      { id: "project_help", name: "Help centre", sourceLocale: "en", targetLocales: ["fr-FR"] },
    ],
    startedAt: "2026-03-03T09:00:00.000Z",
    startedDay: "2026-03-03",
    today: reportsToday,
    canLogTime: true,
    summary: { pendingDays: 0, oldestMarkedAt: null },
    rateCardNames: ["Standard 2026", "Agency B"],
    financial: true,
    canManage: true,
  };
}

export function createReportsSettings(overrides: Partial<ReportSettings> = {}): ReportSettings {
  // Settings differ by role; a test sets the fields of the role it needs.
  return { ...defaultReportsSettings(), ...overrides } as ReportSettings;
}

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
    tasks: 3,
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

/** The workspace's members, as the Person filter lists them. */
export const reportsMembers = [
  {
    userId: "0f4c1b7a-6c1e-4a52-8d3a-7b9e5f2c4d01",
    displayName: "Mina Park",
    avatarUrl: null,
    status: "active",
  },
  {
    userId: "5b0d8a3e-2f64-4f0b-9a43-1c7e2d9f6b02",
    displayName: "Tom Weber",
    avatarUrl: null,
    status: "active",
  },
];

export const reportsTasks = [
  {
    id: "job_release",
    title: "Release 4.2 strings",
    projectId: "project_web",
    status: "running",
    createdAt: "2026-10-14T09:00:00.000Z",
  },
  {
    id: "job_billing",
    title: "Help centre: billing articles",
    projectId: "project_help",
    status: "queued",
    createdAt: "2026-10-09T09:00:00.000Z",
  },
];

/** The Release task's own report, priced by its own Standard 2026 card on translation. */
export const reportsTaskReport: TaskReport = {
  task: {
    id: "job_release",
    title: "Release 4.2 strings",
    kind: "translation",
    status: "waiting_for_review",
    projectId: "project_web",
    createdAt: "2026-10-14T09:00:00.000Z",
    sourceLocale: "en",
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
function memberTaskReport(): TaskReport {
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

/** The reports the person gets by email: costs, and one project's words, last not sent. */
export const reportsEmails: ReportEmail[] = [
  {
    id: "email_costs",
    report: "costs",
    view: "",
    frequency: "monthly",
    weekday: null,
    timeZone: "Europe/Berlin",
    nextRunAt: "2026-11-01T06:00:00Z",
    lastSentAt: "2026-10-01T05:02:00Z",
    lastError: null,
  },
  {
    id: "email_words",
    report: "words",
    view: "project=project_web&language=de-DE",
    frequency: "weekly",
    weekday: 5,
    timeZone: "Europe/Berlin",
    nextRunAt: "2026-10-23T05:00:00Z",
    lastSentAt: null,
    lastError: "report_unavailable",
  },
];

/** The JSON body each Reports endpoint answers with, keyed by endpoint. */
export function reportsResponseBodies(settings = createReportsSettings()) {
  return {
    settings: { settings },
    activity: { activity: reportsActivity },
    "step-times": { stepTimes: reportsStepTimes },
    "ai-usage": { aiUsage: reportsAiUsage },
    "word-series": { wordSeries: createReportsWordSeries() },
    words: {
      wordCounts: {
        unit: "words",
        step: "translation",
        mode: "arrived",
        groupBy: "project",
        ...createReportsWordCounts(),
      },
    },
    time: {
      time: settings.financial ? reportsLoggedTime : { ...reportsLoggedTime, automated: null },
    },
    contributors: {
      contributors: settings.financial
        ? reportsContributors
        : {
            ...reportsContributors,
            financial: false,
            rows: reportsContributors.rows
              .slice(0, 1)
              .map((row) => ({ ...row, spentUsd: null, unpriced: 0 })),
            totals: { ...reportsContributors.totals, people: 1, spentUsd: null },
          },
    },
    costs: { costs: reportsCosts },
    "cost-estimate": { costEstimate: { ...reportsCostEstimate, unit: "words" as const } },
    budgets: { budgets: reportsBudgets },
    "rate-cards": { rateCards: reportsRateCards, canManage: settings.canManage },
    jobs: { jobs: reportsTasks },
    "task-report": { taskReport: settings.financial ? reportsTaskReport : memberTaskReport() },
    // The task's analysis is done; a test sets a pending or failed step itself.
    "task-analysis": { analysis: [] },
    "task-rates": { taskRate: {} },
    "time-entry": { timeEntry: { id: "time_mina" } },
    emails: { reportEmails: reportsEmails },
    "put emails": { reportEmail: reportsEmails[0] },
  };
}

export type ReportsEndpoint = keyof ReturnType<typeof reportsResponseBodies>;

export type ReportsApiCall = {
  endpoint: string;
  method: "get" | "put" | "post" | "patch" | "delete";
  args: { query?: Record<string, string>; json?: unknown; param?: Record<string, string> };
};

/** What a stand-in API client answers with, and the calls it received. */
export type ReportsApiState = {
  calls: ReportsApiCall[];
  bodies: Record<string, unknown>;
  /** A status per endpoint, for failures; 200 otherwise. */
  statuses?: Record<string, number>;
  /** Requests ("post time-entries") that wait for a promise before answering. */
  holds?: Record<string, Promise<void>>;
  savedViews?: SavedViewRecord[];
};

/**
 * A stand-in for go-svc's Reports routes, for component tests: `useGoSvcClient` answering with
 * a client whose requests are recorded by endpoint and answered from `bodies`.
 */
export function reportsGoSvcClient(state: ReportsApiState) {
  const client = new GoSvcClient({
    baseUrl: "http://localhost",
    getAccessToken: () => "test-access-token",
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (/^\/v1\/orgs\/[^/]+\/members$/.test(url.pathname))
        return Response.json({ members: reportsMembers });
      if (/^\/v1\/orgs\/[^/]+\/saved-views$/.test(url.pathname))
        return Response.json({ savedViews: state.savedViews ?? [] });
      const match = /^\/v1\/orgs\/([^/]+)\/reports\/(.+)$/.exec(url.pathname);
      if (!match) throw new Error(`Unexpected go-svc request: ${url.pathname}`);
      const param: Record<string, string> = { organizationSlug: decodeURIComponent(match[1]) };
      const segments = match[2].split("/").map(decodeURIComponent);
      const name = endpointName(segments, param);
      const method = (init?.method ?? "GET").toLowerCase() as ReportsApiCall["method"];
      const query = Object.fromEntries(url.searchParams);
      const json = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
      state.calls.push({ endpoint: name, method, args: { param, query, json } });
      // An answer for one method ("put rate-cards") wins over the endpoint's own.
      const status = state.statuses?.[`${method} ${name}`] ?? state.statuses?.[name] ?? 200;
      await waitForHold(state.holds?.[`${method} ${name}`], init?.signal ?? undefined);
      // Status 0 stands for go-svc not answering at all, as fetch fails then.
      if (status === 0) throw new TypeError("Failed to fetch");
      if (query.format === "csv" && status === 200)
        return new Response("a,b\n1,2\n", {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${name}.csv"`,
          },
        });
      const body = state.bodies[`${method} ${name}`] ?? state.bodies[name] ?? {};
      // A string stands for a body that is not JSON, as a load balancer's error page is.
      return new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    },
  });
  return () => ({ client, loading: false });
}

/** Wait for a held answer, or stop at once if the request was cancelled. */
function waitForHold(hold: Promise<void> | undefined, signal?: AbortSignal) {
  if (!hold && !signal) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal?.addEventListener("abort", onAbort, { once: true });
    void (hold ?? Promise.resolve()).then(
      () => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      },
      (error) => {
        signal?.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

/** The endpoint a path names, as the tests know it, with its path values. */
function endpointName(segments: string[], param: Record<string, string>) {
  if (segments[0] === "words" && segments[1] === "series") return "word-series";
  if (segments[0] === "tasks" && segments.length === 3) {
    param.jobId = segments[1];
    return segments[2] === "report" ? "task-report" : "task-analysis";
  }
  if (segments[0] === "emails" && segments.length === 2) {
    param.id = segments[1];
    return "email";
  }
  if (segments[0] === "time-entries" && segments.length === 2) {
    param.id = segments[1];
    return "time-entry";
  }
  return segments.join("/");
}
