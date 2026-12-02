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
import { getJobInputPayloadString } from "@/lib/projects/jobs/native-job-source-file-display";

import type { JobRow } from "./jobs-page-view";
import type { MyJobsTab } from "./jobs-list-url-state";
import { compareDueSoonestFirst, compareRecentFirst, jobDueDate } from "./jobs-view-helpers";

/** What a job asks of the person looking at My Jobs, in the order the page shows it. */
export const MY_JOBS_INTENTS = ["attention", "in_progress", "stale", "completed"] as const;

export type MyJobsIntent = (typeof MY_JOBS_INTENTS)[number];

/** Open work with no update for this long is set apart rather than mixed in with live work. */
export const STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

/** Jobs for one source file made within this window are one request across locales. */
const RELATED_JOBS_WINDOW_MS = 10 * 60 * 1000;

const CLOSED_STATUSES = new Set<string>(["succeeded", "cancelled"]);
const ATTENTION_STATUSES = new Set<string>(["failed", "waiting_for_review"]);

/**
 * One row on My Jobs: a single job, or several jobs started together for one source file in
 * different locales.
 */
export type MyJobsItem = {
  key: string;
  jobs: JobRow[];
};

export type MyJobsSection = {
  intent: MyJobsIntent;
  items: MyJobsItem[];
  jobCount: number;
};

function timestamp(value: string | null | undefined) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

export function isClosedJob(job: Pick<JobRow, "status">) {
  return CLOSED_STATUSES.has(job.status);
}

/** Open work with no update for a month and no due date: a dated job is still on someone's plan. */
export function isStaleJob(
  job: Pick<JobRow, "status" | "updatedAt" | "externalDueDate" | "dueAt">,
  now: number,
) {
  if (isClosedJob(job) || ATTENTION_STATUSES.has(job.status)) return false;
  if (jobDueDate(job)) return false;
  const updatedAt = timestamp(job.updatedAt);
  return updatedAt !== null && now - updatedAt > STALE_AFTER_MS;
}

/**
 * Where a job belongs on My Jobs. A queued job assigned to you is yours to start, so it needs
 * attention; a queued job you created is just waiting its turn.
 */
export function classifyMyJob(job: JobRow, tab: MyJobsTab, now: number): MyJobsIntent {
  if (isClosedJob(job)) return "completed";
  if (ATTENTION_STATUSES.has(job.status)) return "attention";
  if (isStaleJob(job, now)) return "stale";
  if (tab === "assigned" && job.status === "queued") return "attention";
  return "in_progress";
}

function relatedJobsKey(job: JobRow) {
  if (job.externalProviderKind) return null;
  const sourceFileId = getJobInputPayloadString(job.inputPayload, "sourceFileId");
  if (!sourceFileId) return null;
  // Tasks handed to different people stay apart even when they share a file.
  return [
    job.projectId ?? "workspace",
    job.kind,
    job.status,
    job.ownerUserId ?? "",
    sourceFileId,
  ].join("|");
}

/**
 * Folds jobs started together for one source file (one per target locale) into a single item.
 * Only jobs with the same status and owner are folded, so each item reads as one state and one
 * person's work. Input order is kept.
 */
export function groupRelatedJobs(jobs: JobRow[]): MyJobsItem[] {
  const items: MyJobsItem[] = [];
  const openByKey = new Map<string, { item: MyJobsItem; createdAt: number }>();

  for (const job of jobs) {
    const key = relatedJobsKey(job);
    const createdAt = timestamp(job.createdAt);
    if (key && createdAt !== null) {
      const open = openByKey.get(key);
      if (open && Math.abs(open.createdAt - createdAt) <= RELATED_JOBS_WINDOW_MS) {
        open.item.jobs.push(job);
        continue;
      }
      const item = { key: `${key}|${job.id}`, jobs: [job] };
      openByKey.set(key, { item, createdAt });
      items.push(item);
      continue;
    }
    items.push({ key: job.id, jobs: [job] });
  }

  return items;
}

function sortForIntent(intent: MyJobsIntent, jobs: JobRow[]) {
  if (intent === "attention") {
    // Failures first: they block delivery and nothing else will move them.
    return jobs.toSorted((a, b) => {
      const aFailed = a.status === "failed" ? 0 : 1;
      const bFailed = b.status === "failed" ? 0 : 1;
      return aFailed - bFailed || compareDueSoonestFirst(a, b);
    });
  }
  if (intent === "in_progress") return jobs.toSorted(compareDueSoonestFirst);
  return jobs.toSorted(compareRecentFirst);
}

/** The non-empty sections of one My Jobs tab, in page order. */
export function buildMyJobsSections(jobs: JobRow[], tab: MyJobsTab, now: number): MyJobsSection[] {
  const byIntent = new Map<MyJobsIntent, JobRow[]>(MY_JOBS_INTENTS.map((intent) => [intent, []]));
  for (const job of jobs) {
    byIntent.get(classifyMyJob(job, tab, now))?.push(job);
  }

  return MY_JOBS_INTENTS.flatMap((intent) => {
    const sectionJobs = byIntent.get(intent) ?? [];
    if (sectionJobs.length === 0) return [];
    return [
      {
        intent,
        items: groupRelatedJobs(sortForIntent(intent, sectionJobs)),
        jobCount: sectionJobs.length,
      },
    ];
  });
}

/** Open jobs that are moving or waiting on someone; idle and finished jobs do not count. */
export function countActiveJobs(jobs: JobRow[], now: number) {
  return jobs.filter((job) => !isClosedJob(job) && !isStaleJob(job, now)).length;
}

export function countAttentionJobs(jobs: JobRow[], tab: MyJobsTab, now: number) {
  return jobs.filter((job) => classifyMyJob(job, tab, now) === "attention").length;
}

/**
 * The tab to open when the URL names none: Assigned when it has active work, else Created when
 * that does; otherwise whichever has any jobs at all.
 */
export function pickDefaultMyJobsTab(
  assigned: JobRow[],
  created: JobRow[],
  now: number,
): MyJobsTab {
  if (countActiveJobs(assigned, now) > 0) return "assigned";
  if (countActiveJobs(created, now) > 0) return "created";
  return assigned.length === 0 && created.length > 0 ? "created" : "assigned";
}

const DEFAULT_FILE_TITLE_TIMESTAMP = / · \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** Drops the creation time from a default file job title; the row shows its own time. */
export function stripDefaultTitleTimestamp(title: string) {
  return title.replace(DEFAULT_FILE_TITLE_TIMESTAMP, "");
}

export type MyJobAction = {
  kind: "review" | "open_editor" | "view_error" | "details";
  emphasis: "primary" | "outline" | "quiet";
};

/**
 * The one button a row offers, if any. Only work that needs you gets a primary button; finished
 * and background work stays quiet so the rows that need you stand out. The title always links to
 * the job's details.
 */
export function myJobRowAction(
  job: JobRow,
  input: { tab: MyJobsTab; intent: MyJobsIntent; canOpenEditor: boolean },
): MyJobAction | null {
  if (job.status === "failed") return { kind: "view_error", emphasis: "outline" };
  if (job.status === "waiting_for_review") {
    return input.canOpenEditor
      ? { kind: "review", emphasis: "primary" }
      : { kind: "details", emphasis: "outline" };
  }
  if (job.status === "cancelled") return null;
  if (input.intent === "attention") {
    return input.canOpenEditor
      ? { kind: "open_editor", emphasis: "primary" }
      : { kind: "details", emphasis: "outline" };
  }
  if (!input.canOpenEditor) return null;
  if (job.status === "succeeded" || input.tab === "assigned") {
    return { kind: "open_editor", emphasis: "quiet" };
  }
  return null;
}
