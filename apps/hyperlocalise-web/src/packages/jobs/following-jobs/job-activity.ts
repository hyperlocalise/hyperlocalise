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
import type { JobDetailChange, JobEventNames, JobEventRecord, JobRetryPlan } from "./job-event";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

export type JobActivityLocaleStatus =
  | "pending"
  | "translating"
  | "retrying"
  | "completed"
  | "failed";

export type JobActivityLocale = {
  locale: string;
  status: JobActivityLocaleStatus;
  translatedCount: number | null;
  totalCount: number | null;
  reusedCount: number | null;
  /** Strings the job left for people. They are not part of `translatedCount`. */
  heldCount: number;
  /** The attempt the locale waits for, while its status is `retrying`. */
  retry: JobRetryPlan | null;
};

/** Whether a retry's due time is still ahead. False for retries that start at once. */
export function isRetryWaiting(retry: JobRetryPlan | null, now: number) {
  return retry?.nextAttemptAt != null && Date.parse(retry.nextAttemptAt) > now;
}

export type JobActivityRunStage = "preparing" | "translating" | "succeeded" | "failed" | "stopped";

export type JobActivityRun = {
  kind: "run";
  id: string;
  startedAt: string;
  endedAt: string | null;
  /** When a later run or action, such as a cancel, cut the run off before it ended by itself. */
  stoppedAt: string | null;
  stage: JobActivityRunStage;
  stringCount: number | null;
  glossaryTermCount: number | null;
  failureCode: string | null;
  /** Why most strings failed, when the run recorded it. More exact than `failureCode`. */
  failureCause: string | null;
  followUpJobId: string | null;
  locales: JobActivityLocale[];
  steps: JobEventRecord[];
};

export type JobActivityAction = {
  kind: "action";
  id: string;
  type:
    | "job_cancelled"
    | "job_retried"
    | "job_marked_failed"
    | "job_marked_done"
    | "job_reopened"
    | "job_details_changed"
    | "job_undone";
  actorUserId: string | null;
  createdAt: string;
  /** What a `job_details_changed` row says is different now. */
  change?: JobDetailChange;
  /** What a `job_undone` row did to the job's translations. */
  undone?: { restoredCount: number; skippedCount: number };
  /** The languages a `job_retried` or `job_undone` row covered, when it was not the whole job. */
  locales?: string[];
};

export type JobActivityItem = JobActivityRun | JobActivityAction;

/** What happened on a job, and how fresh it is. */
export type JobActivity = {
  /** `null` while the first load is in flight. */
  items: JobActivityItem[] | null;
  /** Names the people and teams that assignee changes point to. */
  names?: JobEventNames;
  /** The job changed and its new events are still loading, so these are the ones from before. */
  isPrevious: boolean;
  /** Nothing loaded, or a run is going and the last refresh failed, so it is no longer live. */
  loadFailed: boolean;
  /** When the events were last read. */
  now: number;
};

const UNKNOWN_RUN_ID = "unknown-run";

function ensureLocale(run: JobActivityRun, locale: string): JobActivityLocale {
  let entry = run.locales.find((item) => item.locale === locale);
  if (!entry) {
    entry = {
      locale,
      status: "pending",
      translatedCount: null,
      totalCount: null,
      reusedCount: null,
      heldCount: 0,
      retry: null,
    };
    run.locales.push(entry);
  }
  return entry;
}

function isLocaleSettled(locale: JobActivityLocale) {
  return locale.status === "completed" || locale.status === "failed";
}

/** The strings a locale still has to translate, without the ones left for people. */
export function remainingStrings(
  locale: Pick<JobActivityLocale, "translatedCount" | "totalCount" | "heldCount">,
) {
  return Math.max(0, (locale.totalCount ?? 0) - (locale.translatedCount ?? 0) - locale.heldCount);
}

/** Progress is only recorded every so many strings, so a finished locale's count can be behind. */
function completeLocale(locale: JobActivityLocale) {
  locale.status = "completed";
  if (locale.totalCount != null) {
    locale.translatedCount = Math.max(0, locale.totalCount - locale.heldCount);
  }
}

function applyRunEvent(run: JobActivityRun, event: JobEventRecord) {
  switch (event.type) {
    case "job_started":
      for (const locale of event.payload.targetLocales) ensureLocale(run, locale);
      break;
    case "context_ready":
      run.glossaryTermCount = event.payload.glossaryTermCount;
      break;
    case "guideline_context":
      break;
    case "strings_extracted":
      run.stringCount = event.payload.stringCount;
      break;
    case "translations_reused": {
      if (!event.locale) break;
      const locale = ensureLocale(run, event.locale);
      locale.reusedCount = event.payload.reusedCount;
      locale.translatedCount = event.payload.reusedCount;
      locale.totalCount = event.payload.totalCount;
      break;
    }
    case "locale_progress": {
      run.stage = "translating";
      if (!event.locale) break;
      const locale = ensureLocale(run, event.locale);
      locale.translatedCount = event.payload.translatedCount;
      locale.totalCount = event.payload.totalCount;
      locale.heldCount = event.payload.heldCount ?? 0;
      // Other strings of the locale can finish while some still wait for their next attempt.
      const waiting =
        remainingStrings(locale) > 0 && isRetryWaiting(locale.retry, Date.parse(event.createdAt));
      if (!isLocaleSettled(locale) && !waiting) {
        locale.status = "translating";
        locale.retry = null;
      }
      break;
    }
    case "locale_retrying": {
      run.stage = "translating";
      if (!event.locale) break;
      const locale = ensureLocale(run, event.locale);
      if (!isLocaleSettled(locale)) {
        locale.status = "retrying";
        locale.retry = event.payload;
      }
      break;
    }
    case "locale_completed": {
      if (!event.locale) break;
      const locale = ensureLocale(run, event.locale);
      locale.heldCount = event.payload.heldCount ?? locale.heldCount;
      completeLocale(locale);
      break;
    }
    case "locale_failed": {
      if (!event.locale) break;
      ensureLocale(run, event.locale).status = "failed";
      break;
    }
    case "job_succeeded":
      run.stage = "succeeded";
      run.endedAt = event.createdAt;
      run.followUpJobId = event.payload.followUpJobId;
      for (const locale of event.payload.completedLocales) {
        completeLocale(ensureLocale(run, locale));
      }
      for (const locale of event.payload.failedLocales) {
        ensureLocale(run, locale).status = "failed";
      }
      break;
    case "job_failed":
      run.stage = "failed";
      run.endedAt = event.createdAt;
      run.failureCode = event.payload.code;
      run.failureCause = event.payload.cause ?? null;
      run.followUpJobId = event.payload.followUpJobId;
      for (const locale of run.locales) {
        if (locale.status !== "completed") locale.status = "failed";
      }
      break;
    case "job_cancelled":
    case "job_retried":
    case "job_marked_failed":
    case "job_marked_done":
    case "job_reopened":
    case "job_details_changed":
    case "job_undone":
      break;
    default:
      assertNever(event);
  }
}

export function isJobStatusActive(status: string) {
  return status === "queued" || status === "running";
}

/** Keep polling briefly after status settles so late terminal events are not missed. */
export const JOB_TERMINAL_EVENT_POLL_GRACE_MS = 30_000;

function isTerminalJobEvent(event: JobEventRecord) {
  return event.type === "job_succeeded" || event.type === "job_failed";
}

/**
 * Newest workflow run that still owns the job. `job_retried` starts a new
 * attempt; if it is the latest event with no following run id, the new run
 * has not written anything yet.
 */
export function latestWorkflowRunId(events: JobEventRecord[] | undefined) {
  if (!events) return null;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.type === "job_retried") return null;
    if (event.workflowRunId) return event.workflowRunId;
  }
  return null;
}

export function hasTerminalJobEvent(
  events: JobEventRecord[] | undefined,
  workflowRunId?: string | null,
) {
  const runId = workflowRunId || latestWorkflowRunId(events);
  if (!runId) return false;
  return (
    events?.some((event) => event.workflowRunId === runId && isTerminalJobEvent(event)) ?? false
  );
}

export function shouldPollJobEvents(
  status: string,
  events: JobEventRecord[] | undefined,
  options?: { waitingForTerminalEventMs?: number; workflowRunId?: string | null },
) {
  if (isJobStatusActive(status)) {
    return true;
  }
  if (status !== "succeeded" && status !== "failed") {
    return false;
  }
  if (hasTerminalJobEvent(events, options?.workflowRunId)) {
    return false;
  }
  const waited = options?.waitingForTerminalEventMs ?? 0;
  return waited < JOB_TERMINAL_EVENT_POLL_GRACE_MS;
}

function settledStageForJobStatus(status: string): JobActivityRunStage {
  if (status === "succeeded") return "succeeded";
  if (status === "failed") return "failed";
  return "stopped";
}

/**
 * Groups a job's events into run cards (one per workflow attempt) and user
 * actions, in the order they happened. A run without a terminal event is
 * `stopped` once a later item exists; the latest one follows the job status,
 * since terminal events are best-effort.
 */
/** A change to the job's fields or an undo leaves the job's work where it was. */
function movesWork(item: JobActivityItem) {
  return item.kind === "run" || (item.type !== "job_details_changed" && item.type !== "job_undone");
}

/**
 * The newest item that says where the job's work is: field changes and undos made since don't
 * count, so editing a failed job keeps its failed run as the latest.
 */
export function latestWorkItem(items: readonly JobActivityItem[]): JobActivityItem | undefined {
  return items.findLast(movesWork);
}

export function buildJobActivity(
  events: readonly JobEventRecord[],
  options: { jobStatus: string },
): JobActivityItem[] {
  const items: JobActivityItem[] = [];
  const runsById = new Map<string, JobActivityRun>();

  for (const event of events) {
    if (
      event.type === "job_cancelled" ||
      event.type === "job_retried" ||
      event.type === "job_marked_failed" ||
      event.type === "job_marked_done" ||
      event.type === "job_reopened"
    ) {
      items.push({
        kind: "action",
        id: event.id,
        type: event.type,
        actorUserId: event.actorUserId,
        createdAt: event.createdAt,
        ...(event.type === "job_retried" && event.payload.targetLocales?.length
          ? { locales: event.payload.targetLocales }
          : {}),
      });
      continue;
    }
    if (event.type === "job_details_changed") {
      items.push({
        kind: "action",
        id: event.id,
        type: event.type,
        actorUserId: event.actorUserId,
        createdAt: event.createdAt,
        change: event.payload,
      });
      continue;
    }
    if (event.type === "job_undone") {
      items.push({
        kind: "action",
        id: event.id,
        type: event.type,
        actorUserId: event.actorUserId,
        createdAt: event.createdAt,
        undone: event.payload,
        locales: event.locale ? [event.locale] : undefined,
      });
      continue;
    }

    const runId = event.workflowRunId ?? UNKNOWN_RUN_ID;
    let run = runsById.get(runId);
    if (!run) {
      run = {
        kind: "run",
        id: runId,
        startedAt: event.createdAt,
        endedAt: null,
        stoppedAt: null,
        stage: "preparing",
        stringCount: null,
        glossaryTermCount: null,
        failureCode: null,
        failureCause: null,
        followUpJobId: null,
        locales: [],
        steps: [],
      };
      runsById.set(runId, run);
      items.push(run);
    }
    run.steps.push(event);
    applyRunEvent(run, event);
  }

  // Editing a field does not end a run, so only a later run or action marks one stopped.
  items.forEach((item, index) => {
    if (item.kind !== "run" || item.endedAt) return;
    const stop = items.slice(index + 1).find(movesWork);
    if (stop) {
      item.stage = "stopped";
      item.stoppedAt = stop.kind === "run" ? stop.startedAt : stop.createdAt;
    } else if (!isJobStatusActive(options.jobStatus)) {
      item.stage = settledStageForJobStatus(options.jobStatus);
    }
  });

  return items;
}
