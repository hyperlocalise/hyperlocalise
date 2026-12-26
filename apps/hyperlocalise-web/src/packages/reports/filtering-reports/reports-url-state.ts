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
import {
  AI_CHANNELS,
  AI_KEY_TYPES,
  AI_ORIGINS,
  AI_USAGE_DIMENSIONS,
  AI_USAGE_MEASURES,
  type AiUsageDimension,
} from "@/packages/reports/measuring-work/ai-usage-origins";
import { addDays } from "@/packages/reports/measuring-work/report-period";
import {
  REPORT_STEPS,
  REPORT_UNITS,
  WORD_COUNT_GROUPINGS,
  WORD_COUNT_INTERVALS,
  WORD_COUNT_SPLITS,
  type ReportStep,
  type ReportUnit,
  type WordCountGrouping,
  type WordCountInterval,
  type WordCountSplit,
} from "@/packages/reports/measuring-work/report-units";

/**
 * The Reports page's tab, dates and filters, kept in the URL so a view can be shared and Back
 * returns to it. Values left at their default stay out of the URL.
 */

export const REPORTS_TABS = [
  "activity",
  "words",
  "contributors",
  "time",
  "ai",
  "costs",
  "estimate",
  "budgets",
] as const;
export type ReportsTab = (typeof REPORTS_TABS)[number];

/** The tabs for roles that cannot see what work costs: only their own time and work. */
export const MEMBER_TABS: readonly ReportsTab[] = ["time", "contributors"];

/**
 * The page's top-level tabs, each holding related reports. The URL keeps the report's own tab,
 * so the group follows from it.
 */
export const REPORTS_GROUPS = {
  overview: ["activity"],
  output: ["words", "ai"],
  people: ["contributors", "time"],
  money: ["costs", "estimate", "budgets"],
} as const satisfies Record<string, readonly ReportsTab[]>;
export type ReportsGroup = keyof typeof REPORTS_GROUPS;

export function reportsGroupOf(tab: ReportsTab): ReportsGroup {
  const groups = Object.keys(REPORTS_GROUPS) as ReportsGroup[];
  return (
    groups.find((group) => (REPORTS_GROUPS[group] as readonly ReportsTab[]).includes(tab)) ??
    "overview"
  );
}

/** The groups that hold any of `tabs`, each with its tabs in `tabs`' order. */
export function visibleReportsGroups(tabs: readonly ReportsTab[]) {
  return (Object.keys(REPORTS_GROUPS) as ReportsGroup[]).flatMap((group) => {
    const inGroup = tabs.filter((tab) => reportsGroupOf(tab) === group);
    return inGroup.length ? [{ group, tabs: inGroup }] : [];
  });
}

/**
 * The ready-made date ranges, which move with today, and "custom" for dates chosen by hand.
 * Months and quarters are UTC calendar months, as Reports' days are.
 */
export const REPORTS_RANGES = [
  // The last 7, 28 or 90 days (`REPORT_PRESET_DAYS`), spelled out so the type keeps each value.
  "7",
  "28",
  "90",
  "month",
  "last_month",
  "quarter",
  "all",
  "custom",
] as const;
export type ReportsRange = (typeof REPORTS_RANGES)[number];
export type ReportsPreset = Exclude<ReportsRange, "custom">;

/**
 * The UTC days a ready-made range covers, inclusive, as of `today`, never before the day Reports
 * started for the workspace: nothing is counted before it. "all" starts on that day, or today
 * when Reports has not started.
 */
export function presetDates(
  range: ReportsPreset,
  today: string,
  startedDay: string | null,
): { from: string; to: string } {
  if (range === "all")
    return { from: startedDay && startedDay < today ? startedDay : today, to: today };
  const span = calendarSpan(range, today);
  // A span wholly before the start keeps its own days (nothing shows); otherwise it begins there.
  return startedDay && span.from < startedDay && startedDay <= span.to
    ? { from: startedDay, to: span.to }
    : span;
}

/** A ready-made range's days by the calendar alone, before the Reports start applies. */
function calendarSpan(range: Exclude<ReportsPreset, "all">, today: string) {
  const [year, month] = today.split("-").map(Number) as [number, number];
  const monthStart = (y: number, m: number) =>
    new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10);
  switch (range) {
    case "month":
      return { from: monthStart(year, month), to: today };
    case "last_month":
      return { from: monthStart(year, month - 1), to: addDays(monthStart(year, month), -1) };
    case "quarter":
      return { from: monthStart(year, month - ((month - 1) % 3)), to: today };
    default:
      return { from: addDays(today, -(Number(range) - 1)), to: today };
  }
}

export const WORD_COUNT_MODES = ["arrived", "finished"] as const;
export { AI_USAGE_MEASURES };

/**
 * The details AI usage can be narrowed to besides the page's project and task, each kept in the
 * URL under its own name. Area, channel and key have fixed values; the others come from a row.
 */
export const AI_FILTER_DIMENSIONS = [
  "area",
  "channel",
  "key",
  "feature",
  "model",
  "provider",
  "automation",
  "member",
  "thread",
] as const satisfies readonly AiUsageDimension[];
export type AiFilterDimension = (typeof AI_FILTER_DIMENSIONS)[number];
export type AiFilters = Partial<Record<AiFilterDimension, string>>;

const AI_FILTER_VALUES: Partial<Record<AiFilterDimension, readonly string[]>> = {
  area: AI_ORIGINS,
  channel: AI_CHANNELS,
  key: AI_KEY_TYPES,
};

/** The most tasks an estimate can be made for at once. */
export const MAX_ESTIMATE_TASKS = 50;

export type ReportsUrlState = {
  tab: ReportsTab;
  range: ReportsRange;
  /** Only used with the custom range. */
  from: string | null;
  to: string | null;
  projectId: string | null;
  /** One task, for Activity, Word counts and Time. */
  jobId: string | null;
  /** The tasks a cost estimate is for. */
  jobIds: string[];
  targetLocale: string | null;
  /** One person's work, for Contributors: their user id (Members → View contributions). */
  person: string | null;
  /** Null for the tab's own: see `defaultReportStep`. */
  step: ReportStep | null;
  unit: ReportUnit;
  mode: (typeof WORD_COUNT_MODES)[number];
  groupBy: WordCountGrouping;
  /** Word counts' volume chart: what it splits each bar by, and how long a bar covers. */
  split: WordCountSplit;
  /** Null for the period's own: days, or weeks for a long period. */
  per: WordCountInterval | null;
  page: number;
  rateCard: string | null;
  /** AI usage: the detail its table and chart group by, and a second one to split each by. */
  aiGroup: AiUsageDimension;
  aiThen: AiUsageDimension | null;
  aiMeasure: (typeof AI_USAGE_MEASURES)[number];
  aiFilters: AiFilters;
};

export const DEFAULT_REPORTS_STATE: ReportsUrlState = {
  tab: "activity",
  range: "28",
  from: null,
  to: null,
  projectId: null,
  jobId: null,
  jobIds: [],
  targetLocale: null,
  person: null,
  step: null,
  unit: "words",
  mode: "arrived",
  groupBy: "project",
  split: "project",
  per: null,
  page: 1,
  rateCard: null,
  aiGroup: "area",
  aiThen: null,
  aiMeasure: "tokens",
  aiFilters: {},
};

/**
 * The step a tab shows when none is chosen: Contributors shows people's work at every step (null).
 * Activity and Word counts show translation, which their own switch says.
 */
export function defaultReportStep(tab: ReportsTab): ReportStep | null {
  return tab === "contributors" ? null : "translation";
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function allowed<T extends string>(value: string | null, values: readonly T[], fallback: T): T {
  return value !== null && (values as readonly string[]).includes(value) ? (value as T) : fallback;
}

function text(value: string | null, maxLength = 200): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length <= maxLength ? trimmed : null;
}

export function parseReportsSearchParams(params: URLSearchParams): ReportsUrlState {
  const page = Number(params.get("page"));
  const from = params.get("from");
  const to = params.get("to");
  return {
    tab: allowed(params.get("tab"), REPORTS_TABS, DEFAULT_REPORTS_STATE.tab),
    range: allowed(params.get("range"), REPORTS_RANGES, DEFAULT_REPORTS_STATE.range),
    from: from && DAY.test(from) ? from : null,
    to: to && DAY.test(to) ? to : null,
    projectId: text(params.get("project")),
    jobId: text(params.get("task")),
    jobIds: (params.get("tasks") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter((id) => id.length > 0 && id.length <= 200)
      .slice(0, MAX_ESTIMATE_TASKS),
    targetLocale: text(params.get("language"), 35),
    person: parsePerson(params.get("person")),
    step: allowed<ReportStep | "">(params.get("step"), REPORT_STEPS, "") || null,
    unit: allowed(params.get("unit"), REPORT_UNITS, DEFAULT_REPORTS_STATE.unit),
    mode: allowed(params.get("mode"), WORD_COUNT_MODES, DEFAULT_REPORTS_STATE.mode),
    groupBy: allowed(params.get("group"), WORD_COUNT_GROUPINGS, DEFAULT_REPORTS_STATE.groupBy),
    split: allowed(params.get("split"), WORD_COUNT_SPLITS, DEFAULT_REPORTS_STATE.split),
    per: allowed<WordCountInterval | "">(params.get("per"), WORD_COUNT_INTERVALS, "") || null,
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
    rateCard: text(params.get("card"), 100),
    ...parseAiParams(params),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parsePerson(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed && UUID.test(trimmed) ? trimmed.toLowerCase() : null;
}

function parseAiParams(params: URLSearchParams) {
  const aiGroup = allowed(params.get("ai"), AI_USAGE_DIMENSIONS, DEFAULT_REPORTS_STATE.aiGroup);
  const aiThen = allowed<AiUsageDimension | "">(params.get("ai2"), AI_USAGE_DIMENSIONS, "");
  const aiFilters: AiFilters = {};
  for (const dimension of AI_FILTER_DIMENSIONS) {
    const value = text(params.get(dimension));
    const values = AI_FILTER_VALUES[dimension];
    if (value && (!values || values.includes(value))) aiFilters[dimension] = value;
  }
  return {
    aiGroup,
    aiThen: aiThen && aiThen !== aiGroup ? aiThen : null,
    aiMeasure: allowed(params.get("measure"), AI_USAGE_MEASURES, DEFAULT_REPORTS_STATE.aiMeasure),
    aiFilters,
  };
}

export function buildReportsSearchParams(state: ReportsUrlState): URLSearchParams {
  const params = new URLSearchParams();
  const put = (key: string, value: string | null, fallback: string | null = null) => {
    if (value !== null && value !== fallback) params.set(key, value);
  };
  put("tab", state.tab, DEFAULT_REPORTS_STATE.tab);
  put("range", state.range, DEFAULT_REPORTS_STATE.range);
  if (state.range === "custom") {
    put("from", state.from);
    put("to", state.to);
  }
  put("project", state.projectId);
  put("task", state.jobId);
  if (state.jobIds.length) params.set("tasks", state.jobIds.join(","));
  put("language", state.targetLocale);
  put("person", state.person);
  put("step", state.step);
  put("unit", state.unit, DEFAULT_REPORTS_STATE.unit);
  put("mode", state.mode, DEFAULT_REPORTS_STATE.mode);
  put("group", state.groupBy, DEFAULT_REPORTS_STATE.groupBy);
  put("split", state.split, DEFAULT_REPORTS_STATE.split);
  put("per", state.per);
  if (state.page !== 1) params.set("page", String(state.page));
  put("card", state.rateCard);
  put("ai", state.aiGroup, DEFAULT_REPORTS_STATE.aiGroup);
  put("ai2", state.aiThen);
  put("measure", state.aiMeasure, DEFAULT_REPORTS_STATE.aiMeasure);
  for (const dimension of AI_FILTER_DIMENSIONS) put(dimension, state.aiFilters[dimension] ?? null);
  return params;
}

export function buildReportsHref(pathname: string, state: ReportsUrlState): string {
  const query = buildReportsSearchParams(state).toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * A change that also drops the chosen language when it moves to a project without it, which would
 * leave the report empty. A language stays when the project filter is removed, or when the project
 * is not known: it may be one with older work that no project has now.
 */
export function withProjectLanguage(
  state: Pick<ReportsUrlState, "projectId" | "targetLocale">,
  change: Partial<ReportsUrlState>,
  projects: readonly { id: string; targetLocales: readonly string[] }[],
): Partial<ReportsUrlState> {
  if (!change.projectId || change.projectId === state.projectId) return change;
  const language = "targetLocale" in change ? change.targetLocale : state.targetLocale;
  const project = projects.find((candidate) => candidate.id === change.projectId);
  if (!language || !project || project.targetLocales.includes(language)) return change;
  return { ...change, targetLocale: null };
}

/** The state only Word counts' chart reads, which leaves the table's page where it is. */
const CHART_ONLY_KEYS: readonly (keyof ReportsUrlState)[] = ["split", "per"];
const DATE_KEYS: readonly (keyof ReportsUrlState)[] = ["range", "from", "to"];

/**
 * A change to the state. Changing what is counted or grouped goes back to the first page of
 * the table, since the old page may no longer exist; a change to the chart alone keeps it. New
 * dates go back to their own bar length, since one chosen for other dates may not suit them.
 */
export function applyReportsChange(
  state: ReportsUrlState,
  change: Partial<ReportsUrlState>,
): ReportsUrlState {
  const next = { ...state, ...change };
  const keys = Object.keys(change) as (keyof ReportsUrlState)[];
  const chartOnly = keys.length > 0 && keys.every((key) => CHART_ONLY_KEYS.includes(key));
  if (!("page" in change) && !chartOnly) next.page = 1;
  if (!("per" in change) && keys.some((key) => DATE_KEYS.includes(key))) next.per = null;
  if (change.range && change.range !== "custom") {
    next.from = null;
    next.to = null;
  }
  return next;
}
