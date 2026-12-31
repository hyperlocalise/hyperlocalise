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
import type {
  ActivityReport,
  AiUsageGroup,
  AiUsageReport,
  AiUsageTotals,
  BudgetRow,
  BudgetStatus,
  ContributorsReport,
  CostsReport,
  InternalReport,
  ReportPeriod,
  TimeReport,
  WordCountRow,
  WordCountsReport,
} from "@/lib/go-svc/go-svc-reports-api";
import { getLocaleLabel } from "@/lib/i18n/locales";
import type { ReportEmailReport } from "@/packages/reports/emailing-reports/report-email-view";
import type { ReportsUrlState } from "@/packages/reports/filtering-reports/reports-url-state";
import type { AiUsageDimension } from "@/packages/reports/measuring-work/ai-usage-origins";
import { describeChange } from "@/packages/reports/measuring-work/report-period";
import type {
  ReportStep,
  ReportUnit,
  WordTaskStep,
} from "@/packages/reports/measuring-work/report-units";

/**
 * What a report's email says: its headline figures and the first rows of its table, from the same
 * answer the Reports page shows. Emails are in English, like every email the app sends.
 */

export type ReportEmailFigure = {
  label: string;
  value: string;
  /** Against the days before, when Reports was already counting then. */
  change: string | null;
};

export type ReportEmailTable = {
  /** The first column names the row; the others are its figures. */
  columns: string[];
  rows: string[][];
  /** Rows only the report has. */
  moreRows: number;
  /** What each row counts, for a bar under its name. Only where a row has one figure. */
  amounts?: number[];
};

/** The name of a column that holds language codes. */
export const LANGUAGE_COLUMN = "Language";

export type ReportEmailContent = {
  figures: ReportEmailFigure[];
  table: ReportEmailTable | null;
  /** What to know when reading the figures, such as work without a price. */
  notes: string[];
};

const MAX_ROWS = 10;

export const REPORT_EMAIL_TITLES: Record<ReportEmailReport, string> = {
  activity: "Activity",
  words: "Word counts",
  contributors: "Contributors",
  time: "Time",
  ai: "AI usage",
  costs: "Costs",
  budgets: "Budgets",
};

const UNITS: Record<ReportUnit, string> = {
  words: "Words",
  strings: "Strings",
  characters: "Characters",
  characters_with_spaces: "Characters (with spaces)",
};

const STEPS: Record<ReportStep, string> = { translation: "Translation", review: "Review" };

const WORD_TASK_STEPS: Record<WordTaskStep, string> = {
  translate: "Translate",
  post_edit: "Post-edit",
  proofread: "Proofread",
  other: "Other",
  no_task: "No job",
};

const BUDGET_STATUSES: Record<BudgetStatus, string> = {
  on_track: "On track",
  over_80: "Over 80%",
  forecast_over: "Forecast over",
  over_budget: "Over budget",
};

const AI_DIMENSIONS: Record<AiUsageDimension, string> = {
  area: "Area",
  feature: "Feature",
  model: "Model",
  provider: "Provider",
  channel: "Channel",
  key: "Key",
  project: "Project",
  task: "Job",
  automation: "Automation",
  member: "Member",
  thread: "Chat",
};

const counts = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const count = (value: number) => counts.format(value);
const usd = (value: string | null) => (value === null ? "" : dollars.format(Number(value)));

function duration(minutes: number): string {
  const whole = Math.round(minutes);
  return `${count(Math.floor(whole / 60))} h ${String(whole % 60).padStart(2, "0")} min`;
}

function plural(value: number, one: string, other: string) {
  return `${count(value)} ${value === 1 ? one : other}`;
}

function changeOf(
  current: number,
  previous: number,
  { hasEarlierData, days }: ReportPeriod,
  format: (value: number) => string = count,
): string | null {
  const change = describeChange({ current, previous, hasEarlierData });
  const before = days === 1 ? "the day before" : `the ${days} days before`;
  if (change.kind === "percent")
    return change.value === 0
      ? `Same as ${before}`
      : `${change.value > 0 ? "+" : "-"}${count(Math.abs(change.value))}% on ${before}`;
  if (change.kind === "difference")
    return change.value === 0 ? `Same as ${before}` : `+${format(change.value)} on ${before}`;
  return null;
}

function tableOf(
  columns: string[],
  rows: string[][],
  total = rows.length,
  amounts?: number[],
): ReportEmailTable | null {
  if (rows.length === 0) return null;
  const shown = rows.slice(0, MAX_ROWS);
  return {
    columns,
    rows: shown,
    moreRows: Math.max(0, total - shown.length),
    ...(amounts ? { amounts: amounts.slice(0, MAX_ROWS) } : {}),
  };
}

function uncountedNotes(uncounted: number) {
  return uncounted > 0 ? [`${plural(uncounted, "string", "strings")} could not be counted.`] : [];
}

function activityContent({ current, previous, period, byLanguage, unit, step }: ActivityReport) {
  const name = UNITS[unit];
  return {
    figures: [
      {
        label: `${name} finished`,
        value: count(current.finished),
        change: changeOf(current.finished, previous.finished, period),
      },
      {
        label: `${name} reviewed`,
        value: count(current.reviewed),
        change: changeOf(current.reviewed, previous.reviewed, period),
      },
      {
        label: `${name} to translate`,
        value: count(current.arrived),
        change: changeOf(current.arrived, previous.arrived, period),
      },
    ],
    table: tableOf(
      [LANGUAGE_COLUMN, step === "review" ? `${name} reviewed` : `${name} finished`],
      byLanguage.map(({ targetLocale, units }) => [targetLocale, count(units)]),
      byLanguage.length,
      byLanguage.map(({ units }) => units),
    ),
    notes: uncountedNotes(current.uncounted),
  };
}

function wordRowName(row: WordCountRow, groupBy: WordCountsReport["groupBy"]): string {
  switch (groupBy) {
    case "project":
      return row.projectName ?? "Deleted project";
    case "task":
      return row.jobId ? (row.jobTitle ?? "Deleted job") : "No job (content editor)";
    case "week":
      return row.week ? `Week of ${formatReportDay(row.week)}` : "";
    case "task_step":
      return row.taskStep ? WORD_TASK_STEPS[row.taskStep] : "";
    case "language":
      return row.targetLocale;
  }
}

const WORD_GROUPS: Record<WordCountsReport["groupBy"], string> = {
  project: "Project",
  task: "Job",
  week: "Week",
  task_step: "Job step",
  language: LANGUAGE_COLUMN,
};

function wordsContent(words: WordCountsReport) {
  const name = UNITS[words.unit];
  const byLanguage = words.groupBy === "language";
  const verb = words.mode === "finished" ? "finished" : "that arrived";
  return {
    figures: [
      {
        label: `${name} ${verb} (${STEPS[words.step].toLowerCase()})`,
        value: count(words.total),
        change: null,
      },
    ],
    table: tableOf(
      [WORD_GROUPS[words.groupBy], ...(byLanguage ? [] : [LANGUAGE_COLUMN]), name],
      words.rows.map((row) => [
        wordRowName(row, words.groupBy),
        ...(byLanguage ? [] : [row.targetLocale]),
        count(row.total),
      ]),
      words.groupCount,
      byLanguage ? words.rows.map(({ total }) => total) : undefined,
    ),
    notes: uncountedNotes(words.uncounted),
  };
}

function unpricedNotes(unpriced: number) {
  return unpriced > 0
    ? [`${plural(unpriced, "finished string has", "finished strings have")} no price yet.`]
    : [];
}

function contributorsContent({ rows, totals, unit }: ContributorsReport) {
  const name = UNITS[unit];
  return {
    figures: [
      { label: "People", value: count(totals.people), change: null },
      { label: `${name} finished`, value: count(totals.finished), change: null },
      { label: "Time logged", value: duration(totals.minutes), change: null },
      { label: "Cost of their work", value: usd(totals.spentUsd), change: null },
    ],
    table: tableOf(
      ["Person", `${name} finished`, "Time logged", "Cost"],
      rows.map((row) => [
        row.person ?? "Removed member",
        count(row.finished),
        duration(row.minutes),
        usd(row.spentUsd),
      ]),
    ),
    notes: unpricedNotes(totals.unpriced),
  };
}

function timeContent({ logged, period }: TimeReport) {
  return {
    figures: [
      {
        label: "Time logged",
        value: duration(logged.totals.minutes),
        change: changeOf(logged.totals.minutes, logged.previousMinutes, period, duration),
      },
      { label: "People", value: count(logged.totals.people), change: null },
      { label: "Jobs", value: count(logged.totals.tasks), change: null },
    ],
    table: tableOf(
      ["Job", LANGUAGE_COLUMN, "Time logged"],
      logged.rows.map((row) => [
        row.jobTitle ?? "Deleted job",
        row.targetLocale,
        duration(row.minutes),
      ]),
      logged.rowCount,
    ),
    notes: [],
  };
}

/** Billing's names read as words: `review_and_qa` is "Review and qa". */
function aiGroupName({ key, label, other }: AiUsageGroup, dimension: AiUsageDimension) {
  if (other) return "Other";
  if (label) return label;
  if (key === null) return "None";
  if (dimension === "model" || dimension === "provider") return key;
  const words = key
    .replaceAll("_", " ")
    .replace(/\b(ai|qa|api|tms)\b/g, (word) => word.toUpperCase());
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function aiContent(usage: AiUsageReport) {
  const { totals, previous, rows, totalGroups, groupBy, thenBy, period } = usage;
  const tokens = (group: AiUsageTotals) =>
    group.inputTokens + group.outputTokens + group.cacheAndReasoningTokens;
  const hasCharacters = totals.characters > 0;
  // With a second detail, a row for each pair, such as "Translation · openai/gpt-6-luna".
  const lines = rows.flatMap((row) => {
    const name = aiGroupName(row, groupBy);
    if (!thenBy) return [{ name, figures: row as AiUsageGroup }];
    return row.children.map((child) => ({
      name: `${name} · ${aiGroupName(child, thenBy)}`,
      figures: child,
    }));
  });
  return {
    figures: [
      {
        label: "AI credit",
        value: usd(totals.chargeUsd),
        change: changeOf(Number(totals.chargeUsd), Number(previous.chargeUsd), period, (value) =>
          dollars.format(value),
        ),
      },
      {
        label: "AI calls",
        value: count(totals.calls),
        change: changeOf(totals.calls, previous.calls, period),
      },
      {
        label: "Tokens",
        value: count(tokens(totals)),
        change: changeOf(tokens(totals), tokens(previous), period),
      },
      // Lara counts the characters it translates, not tokens.
      ...(hasCharacters
        ? [
            {
              label: "Characters translated",
              value: count(totals.characters),
              change: changeOf(totals.characters, previous.characters, period),
            },
          ]
        : []),
    ],
    table: tableOf(
      [
        thenBy ? `${AI_DIMENSIONS[groupBy]} · ${AI_DIMENSIONS[thenBy]}` : AI_DIMENSIONS[groupBy],
        "Calls",
        "Tokens",
        ...(hasCharacters ? ["Characters"] : []),
        "AI credit",
      ],
      lines.map(({ name, figures }) => [
        name,
        count(figures.calls),
        count(tokens(figures)),
        ...(hasCharacters ? [count(figures.characters)] : []),
        usd(figures.chargeUsd),
      ]),
      lines.length + totalGroups - rows.length,
    ),
    notes:
      totals.unrecordedCharges > 0
        ? [`${plural(totals.unrecordedCharges, "call has", "calls have")} no charge recorded yet.`]
        : [],
  };
}

function costsContent(costs: CostsReport) {
  const outside = Number(costs.outsideProjects?.aiUsd ?? 0) > 0 ? costs.outsideProjects : null;
  return {
    figures: [
      {
        label: "Total spent",
        value: usd(costs.totals.totalUsd),
        change: changeOf(
          Number(costs.totals.totalUsd),
          Number(costs.previousTotalUsd),
          costs.period,
          (value) => dollars.format(value),
        ),
      },
      { label: "People", value: usd(costs.totals.peopleUsd), change: null },
      ...(costs.totals.aiUsd === null
        ? []
        : [{ label: "AI (billed)", value: usd(costs.totals.aiUsd), change: null }]),
    ],
    table: tableOf(
      ["Project", "People", "AI", "Total"],
      [
        ...costs.rows.map((row) => [
          row.projectName,
          usd(row.peopleUsd),
          usd(row.aiUsd),
          usd(row.totalUsd),
        ]),
        ...(outside ? [["Outside any project", "", usd(outside.aiUsd), usd(outside.aiUsd)]] : []),
      ],
    ),
    notes: [
      ...unpricedNotes(costs.unpriced),
      ...(costs.pendingAi > 0
        ? [`${plural(costs.pendingAi, "AI call has", "AI calls have")} no charge recorded yet.`]
        : []),
    ],
  };
}

function budgetsContent(budgets: BudgetRow[]) {
  const over = budgets.filter(({ status }) => status === "over_budget").length;
  const forecastOver = budgets.filter(({ status }) => status === "forecast_over").length;
  return {
    figures: [
      { label: "Projects with a budget", value: count(budgets.length), change: null },
      { label: "Over budget", value: count(over), change: null },
      { label: "Forecast to go over", value: count(forecastOver), change: null },
    ],
    table: tableOf(
      ["Project", "Budget", "Spent", "Forecast", "Status"],
      budgets.map((row) => [
        row.projectName,
        usd(row.budgetUsd),
        usd(row.spentUsd),
        usd(row.forecastUsd),
        BUDGET_STATUSES[row.status],
      ]),
    ),
    notes: [],
  };
}

export function reportEmailContent(
  report: ReportEmailReport,
  answer: InternalReport,
): ReportEmailContent {
  switch (report) {
    case "activity":
      return activityContent(answer.activity as ActivityReport);
    case "words":
      return wordsContent(answer.wordCounts as WordCountsReport);
    case "contributors":
      return contributorsContent(answer.contributors as ContributorsReport);
    case "time":
      return timeContent(answer.time as TimeReport);
    case "ai":
      return aiContent(answer.aiUsage as AiUsageReport);
    case "costs":
      return costsContent(answer.costs as CostsReport);
    case "budgets":
      return budgetsContent(answer.budgets as BudgetRow[]);
  }
}

const dayFormat = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatReportDay(day: string): string {
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}

/** "Dec 14, 2026 to Dec 20, 2026", or the one day. */
export function formatReportDates({ from, to }: { from: string; to: string }): string {
  return from === to ? formatReportDay(from) : `${formatReportDay(from)} to ${formatReportDay(to)}`;
}

/** What the report is narrowed to, in words. Empty for a whole workspace. */
export function reportEmailFilters(state: ReportsUrlState, projectName: string | null): string[] {
  return [
    ...(projectName ? [projectName] : []),
    ...(state.jobId ? ["one job"] : []),
    ...(state.targetLocale ? [getLocaleLabel(state.targetLocale)] : []),
    ...(state.person ? ["one person"] : []),
    ...(Object.keys(state.aiFilters).length > 0 ? ["filtered"] : []),
  ];
}
