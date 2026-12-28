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

/** A job field a person can change on the job page (`update-native-job.ts`). */
export type JobDetailField = "title" | "description" | "due_date" | "assignee";

/** Who has a job, or who may take it when it waits for one of several people. */
export type JobAssignee =
  | { kind: "user"; userId: string }
  | { kind: "agent" }
  | { kind: "audience"; userIds?: string[]; teamIds?: string[] };

/**
 * What a person changed, and what it was. `null` is nothing there. Rows from before the values
 * were saved have neither `from` nor `to`. A description can be a page long, so only that it
 * changed is saved. go-svc writes the same in `job-detail-changes.go`.
 */
export type JobDetailChange =
  | { field: "title"; from?: string | null; to?: string }
  | { field: "description" }
  | { field: "due_date"; from?: string | null; to?: string | null }
  | { field: "assignee"; from?: JobAssignee | null; to?: JobAssignee | null };

/**
 * Why strings or a run failed; see `failure-cause.ts` for the codes. Runs from before it was
 * recorded, and image and video jobs, leave it out.
 */
export type JobFailureCause = {
  /** Why most of the failed strings failed, such as `model_rate_limited`. */
  cause?: string;
  /** How many strings failed for each cause. Missing when no single string failed. */
  failureCounts?: Record<string, number>;
};

/**
 * The attempt a language waits for. The Go file translation workers record it once per language
 * and attempt; Workflow jobs retry at once and leave it out.
 */
export type JobRetryPlan = {
  /** Why strings have no translation yet, such as `model_rate_limited`. */
  cause?: string;
  /** The attempt that comes next: the first retry is attempt 2. */
  attempt?: number;
  maxAttempts?: number;
  /** When the next attempt is due, as an ISO 8601 time. */
  nextAttemptAt?: string;
};

/**
 * Payloads hold counts, locale codes, error codes, IDs, dates, and the titles of guidelines and jobs.
 * Never store source text, translations, passage text, or filenames here.
 */
export type JobEventPayloads = {
  job_started: { targetLocales: string[] };
  context_ready: { glossaryTermCount: number };
  guideline_context:
    | { step: "flag"; enabled: boolean }
    | { step: "retrieve"; status: "called" | "skipped"; localeCount: number }
    | {
        step: "result";
        status: "ok" | "timeout" | "failed" | "skipped";
        code: string | null;
        /**
         * Titles of guidelines included in the prompt, in prompt order.
         * Missing on events recorded before titles were stored.
         */
        titles?: string[];
      }
    | {
        step: "mandatory";
        status: "recorded" | "skipped";
        includedCount: number;
        omittedCount: number;
      }
    | {
        step: "passages";
        status: "recorded" | "skipped";
        passageCount: number;
        documentCount: number;
        searchAvailable: boolean;
      };
  strings_extracted: { stringCount: number; localeCount: number };
  translations_reused: { reusedCount: number; totalCount: number };
  locale_progress: {
    /** Strings with a translation, reused or new. */
    translatedCount: number;
    totalCount: number;
    /** Strings left for people, which `translatedCount` leaves out. Missing when there are none. */
    heldCount?: number;
  };
  locale_retrying: JobRetryPlan;
  locale_completed: {
    fileId: string;
    /** File jobs: strings left for people. Missing when there are none. */
    heldCount?: number;
    /** Image jobs: glossary rules the localized image still broke after QA. */
    glossaryIssueCount?: number;
  };
  locale_failed: JobFailureCause & {
    /** The file made all the same when only a few strings failed, with how many did. */
    fileId?: string;
    failedCount?: number;
    totalCount?: number;
  };
  job_succeeded: {
    completedLocales: string[];
    failedLocales: string[];
    followUpJobId: string | null;
  };
  job_failed: {
    code: string;
    failedLocales: string[];
    followUpJobId: string | null;
    /** The part of the run that crashed, for failures nobody expected. */
    stage?: string;
  } & JobFailureCause;
  job_cancelled: Record<string, never>;
  job_retried: {
    /** The languages a retry of the ones left covered. Missing when the whole job ran again. */
    targetLocales?: string[];
    /** Set when the job had succeeded without these languages. If the retry fails, it does again. */
    previousStatus?: "succeeded";
  };
  job_marked_failed: Record<string, never>;
  job_marked_done: Record<string, never>;
  /** A manager put a task that was marked done back to open. */
  job_reopened: Record<string, never>;
  /**
   * A person changed one of the job's fields. go-svc lists these only when asked with
   * `include=details`: Iris reads every other type as a workflow run.
   */
  job_details_changed: JobDetailChange;
  /** A manager put back the translations the job wrote. go-svc lists it only with `include=undone`. */
  job_undone: { restoredCount: number; skippedCount: number };
};

/** The people and teams that assignee changes point to, by id. */
export type JobEventNames = { users: Record<string, string>; teams: Record<string, string> };

export type JobEventType = keyof JobEventPayloads;

export const JOB_EVENT_TYPES = [
  "job_started",
  "context_ready",
  "guideline_context",
  "strings_extracted",
  "translations_reused",
  "locale_progress",
  "locale_retrying",
  "locale_completed",
  "locale_failed",
  "job_succeeded",
  "job_failed",
  "job_cancelled",
  "job_retried",
  "job_marked_failed",
  "job_marked_done",
  "job_reopened",
  "job_details_changed",
  "job_undone",
] as const satisfies readonly JobEventType[];

export type JobEventInput = {
  [T in JobEventType]: { type: T; locale?: string | null; payload: JobEventPayloads[T] };
}[JobEventType];

export type JobEventRecord = {
  [T in JobEventType]: {
    id: string;
    jobId: string;
    workflowRunId: string | null;
    actorUserId: string | null;
    type: T;
    locale: string | null;
    payload: JobEventPayloads[T];
    createdAt: string;
  };
}[JobEventType];

export function isJobEventType(value: string): value is JobEventType {
  return (JOB_EVENT_TYPES as readonly string[]).includes(value);
}
