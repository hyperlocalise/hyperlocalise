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
import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import { getJobTargetLocaleIds, type ApiJob } from "../../../jobs/_components/jobs-page-view";

/** Rows per page in the overview language table; more than this pages. */
export const PROJECT_OVERVIEW_LANGUAGES_PAGE_SIZE = 6;
/** The search field shows once a project has more target languages than this. */
export const PROJECT_OVERVIEW_LANGUAGE_SEARCH_THRESHOLD = 6;

/**
 * What a language row says in its Status column. A job on the language wins over
 * progress counts: a failed run is the first thing someone has to fix.
 */
export type LanguageStatus =
  | { kind: "failed"; job: ApiJob }
  | { kind: "retry-queued"; job: ApiJob }
  | { kind: "translating"; job: ApiJob }
  | { kind: "review-job"; job: ApiJob }
  | { kind: "needs-review" }
  | { kind: "approved" }
  | { kind: "not-started" }
  | { kind: "words-left"; words: number; strings: number };

export type LanguageStatusFilter =
  | "all"
  | "needs-review"
  | "translating"
  | "failed"
  | "not-started"
  | "approved";

export const LANGUAGE_STATUS_FILTERS: readonly LanguageStatusFilter[] = [
  "all",
  "needs-review",
  "translating",
  "failed",
  "not-started",
  "approved",
];

function newestFirst(left: ApiJob, right: ApiJob) {
  return right.updatedAt.localeCompare(left.updatedAt);
}

/** Open jobs per target language, newest first. Finished and cancelled jobs say nothing about now. */
/**
 * A job the overview shows. Retrying a failed job puts the same job back in the queue, so
 * `retried` (from its `job_retried` event) is the only way to tell a retry from a new job.
 */
export type OverviewJob = ApiJob & { retried?: boolean };

/** A queued job that someone retried after it failed. */
export function isRetryQueued(job: OverviewJob) {
  return job.status === "queued" && job.retried === true;
}

export function openJobsByLocale(jobs: readonly OverviewJob[]): Map<string, OverviewJob[]> {
  const byLocale = new Map<string, OverviewJob[]>();
  for (const job of jobs.toSorted(newestFirst)) {
    if (job.status === "succeeded" || job.status === "cancelled") continue;
    for (const locale of getJobTargetLocaleIds(job)) {
      const list = byLocale.get(locale) ?? [];
      list.push(job);
      byLocale.set(locale, list);
    }
  }
  return byLocale;
}

export function untranslatedWords(row: ProjectLocaleProgressRow) {
  return Math.max(0, row.words.total - row.words.translated);
}

export function awaitingReviewWords(row: ProjectLocaleProgressRow) {
  return Math.max(0, row.words.translated - row.words.approved);
}

/**
 * Strings, not words: a string with no countable words, such as a lone placeholder, is still work
 * when every word is done.
 */
export function untranslatedStrings(row: ProjectLocaleProgressRow) {
  return Math.max(0, row.phrases.total - row.phrases.translated);
}

export function awaitingReviewStrings(row: ProjectLocaleProgressRow) {
  return Math.max(0, row.phrases.translated - row.phrases.approved);
}

export function hasUntranslatedWork(row: ProjectLocaleProgressRow) {
  return untranslatedWords(row) > 0 || untranslatedStrings(row) > 0;
}

export function hasWorkAwaitingReview(row: ProjectLocaleProgressRow) {
  return awaitingReviewWords(row) > 0 || awaitingReviewStrings(row) > 0;
}

export function deriveLanguageStatus(
  row: ProjectLocaleProgressRow,
  openJobs: readonly OverviewJob[] = [],
): LanguageStatus {
  // A retry requeues the failed job itself, so a failure here has not been retried yet.
  const failed = openJobs.find((job) => job.status === "failed");
  if (failed) return { kind: "failed", job: failed };
  const retry = openJobs.find(isRetryQueued);
  if (retry) return { kind: "retry-queued", job: retry };
  const queued = openJobs.find((job) => job.status === "queued");
  const running = openJobs.find((job) => job.status === "running") ?? queued;
  if (running) return { kind: "translating", job: running };
  const review = openJobs.find((job) => job.status === "waiting_for_review");
  if (review) return { kind: "review-job", job: review };

  if (hasWorkAwaitingReview(row)) return { kind: "needs-review" };
  if (row.words.translated === 0 && row.phrases.translated === 0) return { kind: "not-started" };
  if (!hasUntranslatedWork(row)) return { kind: "approved" };
  return {
    kind: "words-left",
    words: untranslatedWords(row),
    strings: untranslatedStrings(row),
  };
}

export function languageStatusMatchesFilter(
  status: LanguageStatus,
  filter: LanguageStatusFilter,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "needs-review":
      return status.kind === "needs-review" || status.kind === "review-job";
    case "translating":
      return status.kind === "translating" || status.kind === "retry-queued";
    case "failed":
      return status.kind === "failed";
    case "not-started":
      return status.kind === "not-started";
    case "approved":
      return status.kind === "approved";
    default:
      return assertNever(filter);
  }
}

export type LanguageRowModel = {
  row: ProjectLocaleProgressRow;
  label: string;
  status: LanguageStatus;
  /** Percent of words translated, unrounded past two decimals, never 100 until complete. */
  translatedPercent: number;
  approvedPercent: number;
};

export function buildLanguageRows(input: {
  locales: readonly ProjectLocaleProgressRow[];
  jobs: readonly ApiJob[];
  getLabel: (locale: string) => string;
}): LanguageRowModel[] {
  const jobsByLocale = openJobsByLocale(input.jobs);
  return input.locales.map((row) => ({
    row,
    label: input.getLabel(row.locale),
    status: deriveLanguageStatus(row, jobsByLocale.get(row.locale)),
    translatedPercent: row.translationProgress,
    approvedPercent: row.approvalProgress,
  }));
}

export function countLanguagesByFilter(
  rows: readonly LanguageRowModel[],
): Record<LanguageStatusFilter, number> {
  const counts = Object.fromEntries(LANGUAGE_STATUS_FILTERS.map((filter) => [filter, 0])) as Record<
    LanguageStatusFilter,
    number
  >;
  for (const row of rows) {
    for (const filter of LANGUAGE_STATUS_FILTERS) {
      if (languageStatusMatchesFilter(row.status, filter)) counts[filter] += 1;
    }
  }
  return counts;
}

export const LANGUAGE_SORTS = ["az", "za", "least-translated", "most-translated"] as const;

export type LanguageSort = (typeof LANGUAGE_SORTS)[number];

function compareByName(left: LanguageRowModel, right: LanguageRowModel) {
  return left.label.localeCompare(right.label) || left.row.locale.localeCompare(right.row.locale);
}

/** By words translated, then approved. Languages that are equally far stay in A–Z order. */
function compareByProgress(left: LanguageRowModel, right: LanguageRowModel) {
  return (
    left.translatedPercent - right.translatedPercent || left.approvedPercent - right.approvedPercent
  );
}

function compareLanguageRows(left: LanguageRowModel, right: LanguageRowModel, sort: LanguageSort) {
  switch (sort) {
    case "az":
      return compareByName(left, right);
    case "za":
      return compareByName(right, left);
    case "least-translated":
      return compareByProgress(left, right) || compareByName(left, right);
    case "most-translated":
      return compareByProgress(right, left) || compareByName(left, right);
    default:
      return assertNever(sort);
  }
}

export function filterLanguageRows(
  rows: readonly LanguageRowModel[],
  input: { query: string; filter: LanguageStatusFilter; sort: LanguageSort },
): LanguageRowModel[] {
  const query = input.query.trim().toLowerCase();
  return rows
    .filter((row) => languageStatusMatchesFilter(row.status, input.filter))
    .filter(
      (row) =>
        !query ||
        row.label.toLowerCase().includes(query) ||
        row.row.locale.toLowerCase().includes(query),
    )
    .toSorted((left, right) => compareLanguageRows(left, right, input.sort));
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: current,
    pageCount,
    first: items.length === 0 ? 0 : start + 1,
    last: Math.min(start + pageSize, items.length),
  };
}

export type WordProgressTotals = {
  total: number;
  approved: number;
  awaitingReview: number;
  untranslated: number;
  /** Whole percent of words translated; 100 only when nothing is left. */
  translatedPercent: number;
  approvedPercent: number;
};

function wholePercent(part: number, total: number, hasWorkLeft: boolean) {
  if (total <= 0) return 0;
  const percent = Math.floor((part / total) * 100);
  return part < total || hasWorkLeft ? Math.min(percent, 99) : 100;
}

export function wordProgressTotals(
  locales: readonly ProjectLocaleProgressRow[],
): WordProgressTotals {
  let total = 0;
  let translated = 0;
  let approved = 0;
  for (const row of locales) {
    total += row.words.total;
    translated += Math.min(row.words.translated, row.words.total);
    approved += Math.min(row.words.approved, row.words.translated, row.words.total);
  }
  return {
    total,
    approved,
    awaitingReview: Math.max(0, translated - approved),
    untranslated: Math.max(0, total - translated),
    translatedPercent: wholePercent(translated, total, locales.some(hasUntranslatedWork)),
    approvedPercent: wholePercent(
      approved,
      total,
      locales.some((row) => hasUntranslatedWork(row) || hasWorkAwaitingReview(row)),
    ),
  };
}

export function selectedWordCount(
  rows: readonly LanguageRowModel[],
  selected: ReadonlySet<string>,
) {
  return rows
    .filter((row) => selected.has(row.row.locale))
    .reduce((sum, row) => sum + untranslatedWords(row.row), 0);
}
