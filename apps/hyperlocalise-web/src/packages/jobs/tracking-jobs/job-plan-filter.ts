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
import { calendarDay, DAY_MS, endOfCalendarDay, startOfDay } from "@/lib/time-zone/calendar-day";

import { isClosedJobStatus } from "./job-status";

/** Values of the Assigned to filter that are not somebody's user id. */
export const ASSIGNED_TO_ME = "me";
export const ASSIGNED_TO_NO_ONE = "none";
export const ASSIGNED_TO_AGENT = "agent";

/** The Due date values with a name of their own. The other one is a `DuePeriod`. */
export const DUE_WORDS = ["overdue", "today", "next_7_days", "none"] as const;
export type DueWord = (typeof DUE_WORDS)[number];

/**
 * How far a job is, as the service counts it: nothing translated, some of it, all of it but not all
 * approved, or all approved.
 */
export const JOB_PROGRESS = ["not_started", "translating", "to_review", "done"] as const;
export type JobProgress = (typeof JOB_PROGRESS)[number];

export const isJobProgress = (value: string): value is JobProgress =>
  (JOB_PROGRESS as readonly string[]).includes(value);

/** Days as `YYYY-MM-DD`. Both ends count, and a missing end is open. */
export type DuePeriod = { from?: string; to?: string };

/**
 * Which jobs a list shows by their languages, who has them, when they are due and how far they are.
 * Values of one filter widen the list, and filters narrow it.
 */
export type JobPlanFilter = {
  locales: readonly string[];
  /** User ids, or one of the words above. */
  assignees: readonly string[];
  /** Words, and at most one period written by `writeDuePeriod`. Kept as words, a link stays current. */
  due: readonly string[];
  progress: readonly JobProgress[];
};

export const NO_JOB_PLAN_FILTER: JobPlanFilter = {
  locales: [],
  assignees: [],
  due: [],
  progress: [],
};

export const hasJobPlanFilter = ({ locales, assignees, due, progress }: JobPlanFilter) =>
  locales.length > 0 || assignees.length > 0 || due.length > 0 || progress.length > 0;

export const isDueWord = (value: string): value is DueWord =>
  (DUE_WORDS as readonly string[]).includes(value);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (value: string) => DAY.test(value) && !Number.isNaN(Date.parse(value));

export const writeDuePeriod = ({ from = "", to = "" }: DuePeriod) => `${from}..${to}`;

/** The days of a Due date value, or null for a word and anything else. */
export function readDuePeriod(value: string): DuePeriod | null {
  const [from = "", to = "", more] = value.split("..");
  if (!value.includes("..") || more !== undefined || (!from && !to)) return null;
  if ((from && !isDay(from)) || (to && !isDay(to)) || (from && to && from > to)) return null;
  return { ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

/** The days someone chose, beside or without the words. */
export const duePeriodOf = (due: readonly string[]): DuePeriod =>
  due.flatMap((value) => readDuePeriod(value) ?? [])[0] ?? {};

/** The Due date values with other days, or without any when both ends are empty. */
export function withDuePeriod(due: readonly string[], period: DuePeriod): string[] {
  const words = due.filter(isDueWord);
  return period.from || period.to ? [...words, writeDuePeriod(period)] : words;
}

/** Ticks a value, or takes it off when it is on. */
export const toggleValue = (values: readonly string[], value: string) =>
  values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

type Moments = { from?: number; to?: number };

/** When the days of a value start and end in the reader's time zone. The end itself is out. */
function dueMoments(value: string, now: number, timeZone: string): Moments | null {
  const today = calendarDay(new Date(now), timeZone);
  const dayAfter = (days: number) =>
    new Date(Date.parse(`${today}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
  const period =
    value === "today"
      ? { from: today, to: today }
      : value === "next_7_days"
        ? { from: today, to: dayAfter(6) }
        : readDuePeriod(value);
  if (!period) return null;
  return {
    ...(period.from ? { from: startOfDay(Date.parse(`${period.from}T00:00:00Z`), timeZone) } : {}),
    ...(period.to ? { to: Date.parse(endOfCalendarDay(period.to, timeZone)) + 1000 } : {}),
  };
}

/** The Due date values as the service takes them: `overdue`, `none`, or two times. */
export function dueQueryValues(due: readonly string[], now: number, timeZone: string): string[] {
  const time = (at: number | undefined) => (at === undefined ? "" : new Date(at).toISOString());
  return due.flatMap((value) => {
    if (value === "overdue" || value === "none") return [value];
    const moments = dueMoments(value, now, timeZone);
    return moments ? [`${time(moments.from)}..${time(moments.to)}`] : [];
  });
}

/**
 * Whether a job from a connected TMS is one of the chosen ones, by its languages and due date. The
 * service does this for our own jobs. The people of a TMS are not our members, so they don't count,
 * and neither does progress, because we don't have the strings of a TMS.
 */
export function jobMatchesPlan(
  job: { locales: readonly string[]; dueDate: string | null; status: string },
  { locales, due }: JobPlanFilter,
  now: number,
  timeZone: string,
) {
  if (locales.length > 0 && !job.locales.some((locale) => locales.includes(locale))) return false;
  if (due.length === 0) return true;
  const dueAt = job.dueDate ? Date.parse(job.dueDate) : Number.NaN;
  return due.some((value) => {
    if (value === "none") return Number.isNaN(dueAt);
    if (value === "overdue") return dueAt < now && !isClosedJobStatus(job.status);
    const moments = dueMoments(value, now, timeZone);
    if (!moments || Number.isNaN(dueAt)) return false;
    return dueAt >= (moments.from ?? -Infinity) && dueAt < (moments.to ?? Infinity);
  });
}
