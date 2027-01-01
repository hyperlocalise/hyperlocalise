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

import { readJobFailureDetails } from "@/lib/projects/jobs/job-failure-details";
import { isMarkableTask } from "@/lib/projects/jobs/person-task";
import type { JobDoneChecks } from "@/packages/jobs/completing-jobs/job-turn";
import type { NextJob } from "@/packages/jobs/following-jobs/job-next-steps";
import { isClosedJobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import type { CustomFieldValues } from "@/packages/custom-fields/defining-fields/custom-field";

export type JobFile = {
  id: string;
  path: string;
  branch: string;
  stringCount: number;
  urgent: boolean;
};

export type JobDetailRecord = {
  id: string;
  projectId: string | null;
  projectName: string | null;
  createdByUserId: string | null;
  ownerUserId: string | null;
  /** On a job's own page, for people on its project: who has it, a person or a vendor team. */
  ownerName?: string | null;
  /** The vendor team the task was given to, if any; its managers hand it on. */
  ownerTeamId?: string | null;
  assigneeType?: "user" | "agent" | null;
  kind: "translation" | "research" | "review" | "proofread" | "sync" | "asset_management";
  type: "string" | "file" | "keys" | null;
  status: "queued" | "running" | "succeeded" | "failed" | "waiting_for_review" | "cancelled";
  inputPayload: unknown;
  /** Set on key jobs: how many strings the job holds. */
  keyCount?: number | null;
  outcomeKind: string | null;
  outcomePayload: unknown;
  lastError: string | null;
  workflowRunId: string | null;
  interactionId: string | null;
  contextSnapshot: unknown;
  reviewCriteria: string | null;
  reviewTargetLocale: string | null;
  reviewConfig: unknown;
  syncConnectorKind: string | null;
  syncDirection: string | null;
  syncExternalIdentifiers: unknown;
  assetType: string | null;
  assetOperation: string | null;
  assetConfig: unknown;
  externalProviderKind: string | null;
  externalJobId: string | null;
  externalTaskId: string | null;
  externalStatus: string | null;
  externalTitle: string | null;
  externalDueDate: string | null;
  dueAt?: string | null;
  /** A manager marked the whole job, or this many of its files, as urgent. */
  urgent?: boolean;
  urgentFileCount?: number;
  externalTargetLocales: string[] | null;
  externalAssignedUsers: string[] | null;
  externalUrl: string | null;
  externalSyncState: string | null;
  externalProviderPayload: Record<string, unknown> | null;
  linkedJobId: string | null;
  /** What generated the translations, once the job has run. Not set for a vendor reader. */
  generationModel?: { provider: string; model: string; credentialSource: string } | null;
  /** The job a task comes after; while that job is unfinished the task waits as queued. */
  afterJobId?: string | null;
  /** On a job's own page: how many unfinished jobs come right after it. */
  laterOpenJobCount?: number;
  /** On a job's own page, for the workspace's people: the first of those jobs, and who has each. */
  nextJobs?: NextJob[];
  /** On the page of an open task for a person: what Mark done would stop on. */
  doneChecks?: JobDoneChecks;
  /**
   * `claim`: anyone eligible in `audience` takes the task; `auto`: the platform gives it to one of
   * them when it opens (`task-audience.ts`).
   */
  assignmentMode?: "direct" | "claim" | "auto";
  /** With `auto`: how the person is picked. */
  autoStrategy?: "least_busy" | "round_robin" | "first" | null;
  /** With an audience: hours after opening when its maker hears nobody has it yet. */
  claimWithinHours?: number | null;
  /** Who may claim the task. Empty for a vendor reader. */
  audience?: Array<{
    kind: "user" | "team";
    id: string;
    name: string;
    roles: string[] | null;
  }> | null;
  /** On a task's own page: whether the reader may claim it now. */
  claimableByMe?: boolean;
  /** When the owner accepted the task; null while they have not answered. */
  ownerAcceptedAt?: string | null;
  /** On a task's own page, for people on its project: who declined it, latest first. */
  declinedBy?: Array<{ userId: string; name: string; reason: string | null; declinedAt: string }>;
  /** On the page of a job on chosen strings: the files they are in, urgent ones first. */
  files?: JobFile[];
  /** On a job's own page: the file the job is on, as the editor names it, on its branch. */
  taskFile?: { sourcePath: string; branch: string } | null;
  providerSourceFiles?: Array<{
    id: string;
    displayName: string;
    sourcePath: string | null;
    resourceType: string | null;
    externalUrl: string | null;
  }>;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  sourceFilename?: string | null;
  sourcePath?: string | null;
  /** Values of the workspace's own fields, by field ID. Native jobs only. */
  customFieldValues?: CustomFieldValues;
};

export type ProviderSourceFile = {
  id: string;
  displayName: string;
  sourcePath: string | null;
  resourceType: string | null;
  externalUrl: string | null;
};

export type ProviderBackedJobFields = {
  externalProviderKind: string;
  externalJobId: string | null;
  externalTaskId: string | null;
  externalStatus: string | null;
  externalTitle: string | null;
  externalDueDate: string | null;
  externalTargetLocales: string[] | null;
  externalAssignedUsers: string[] | null;
  externalUrl: string | null;
  externalSyncState: string | null;
  externalProviderPayload: Record<string, unknown> | null;
  lastError: string | null;
  updatedAt: string;
  providerSourceFiles?: ProviderSourceFile[];
};

export function isProviderBackedJob(
  job: JobDetailRecord,
): job is JobDetailRecord & { externalProviderKind: string } {
  return Boolean(job.externalProviderKind);
}

export function formatJobDetailKind(job: Pick<JobDetailRecord, "kind" | "type">) {
  if (job.type === "keys") {
    return `${job.kind.replace("_", " ")} · keys`;
  }
  if (job.kind === "translation" && job.type) {
    return `translation · ${job.type}`;
  }

  return job.kind.replace("_", " ");
}

export function canRunAgentOnNativeFileJob(job: JobDetailRecord) {
  return (
    !isProviderBackedJob(job) &&
    job.kind === "translation" &&
    job.type === "file" &&
    (job.status === "succeeded" || job.status === "failed")
  );
}

export function canRetryJob(job: JobDetailRecord) {
  return job.kind === "translation" && (job.status === "queued" || job.status === "failed");
}

/**
 * How many languages a file job finished without, when they can be retried on their own. 0 when a
 * follow-up job goes on with them. go-svc's `requeueJob` has the same rule.
 */
export function retryableLanguageCount(job: JobDetailRecord) {
  if (
    isProviderBackedJob(job) ||
    job.kind !== "translation" ||
    job.type !== "file" ||
    job.status !== "succeeded"
  ) {
    return 0;
  }
  const { failedLocales, followUpJobId } = readJobFailureDetails(job);
  return followUpJobId ? 0 : failedLocales.length;
}

function isNativeActiveJob(job: JobDetailRecord) {
  return (
    !isProviderBackedJob(job) &&
    (job.status === "queued" || job.status === "running" || job.status === "waiting_for_review")
  );
}

export function canMarkJobFailed(job: JobDetailRecord) {
  return isNativeActiveJob(job) && job.assigneeType === "agent";
}

/** An open translate, post-edit or proofread task waiting on a person, not an AI or agent job. */
export function canMarkTaskDone(job: JobDetailRecord) {
  return !isProviderBackedJob(job) && isMarkableTask(job);
}

/**
 * A translate, post-edit or proofread task for a person that was marked done, which a manager or
 * the job's creator may reopen (`reopenJob` in go-svc).
 */
export function canReopenTask(job: JobDetailRecord) {
  return (
    !isProviderBackedJob(job) &&
    job.status === "succeeded" &&
    isMarkableTask({ ...job, status: "waiting_for_review" })
  );
}

/** An ended native job of the agent, which may have saved translations to undo, also if it failed. */
export function canUndoTranslations(job: JobDetailRecord) {
  return (
    !isProviderBackedJob(job) &&
    (job.kind === "translation" || job.kind === "review") &&
    job.assigneeType !== "user" &&
    (job.status === "failed" || isClosedJobStatus(job.status))
  );
}

export function canCancelJob(job: JobDetailRecord) {
  return isNativeActiveJob(job);
}

export function buildJobsListHref(organizationSlug: string, projectId: string) {
  return `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs`;
}
