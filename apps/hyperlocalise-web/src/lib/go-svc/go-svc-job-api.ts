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
import type { JobEventNames, JobEventRecord } from "@/lib/job-events/job-events-contract";

import type { Person } from "@/components/ui/person-avatar";
import type {
  Sample,
  SampleError,
  SampleRules,
  SampleString,
  StartSampleValues,
} from "@/packages/qa/checking-samples/sample";
import type { SampleAction } from "@/packages/qa/checking-samples/sample-card";
import type { SampleChoice } from "@/packages/qa/checking-samples/start-sample-dialog";

import type { JobNumbers } from "@/packages/jobs/tracking-jobs/tracked-job";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import type { GoSvcStoredFileDownload } from "./go-svc-stored-file-api";
import { runOperation, type RunOperationOptions } from "./go-svc-operation";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** The numbers of one job of a list. */
export type GoSvcJobNumbers = JobNumbers & { jobId: string };

/** What an undo of a job's translations did, in translations. */
export type GoSvcUndoneTranslations = {
  operationId: string;
  restoredCount: number;
  /** Changed after the job saved them. */
  skippedChangedCount: number;
  /** Locked by a person. */
  skippedLockedCount: number;
  /** The source text waits for review. */
  skippedSourceReviewCount: number;
};

export type GoSvcJobListQuery = {
  /** Every word must be in the job's name, file or id. Jobs that live in a TMS ignore it. */
  search?: string;
  kind?: string;
  type?: string;
  status?: string;
  open?: boolean;
  triage?: boolean;
  relationship?: "assigned" | "created" | "available";
  limit?: number;
  /**
   * Reads every native job in steps of `limit`: the ones after this job ID, in the order of their
   * IDs. Empty for the first step.
   */
  after?: string;
  /** `<field ID>:<value>`, for native jobs: an option ID, true, false or none. */
  field?: string[];
  /** The ID of the custom field that native jobs are sorted by, with a minus for descending. */
  sortField?: string;
  /** Target languages. Several values of one of these four widen the list. */
  locale?: string[];
  /** User ids, or `me`, `agent` or `none`. */
  assignee?: string[];
  /** `overdue`, `none`, or `<from>..<to>` as ISO times: from is in, to is out, either may be empty. */
  due?: string[];
  /** `not_started`, `translating`, `to_review` or `done`. Native jobs with strings only. */
  progress?: string[];
};

/** A sample with its rules, and what the reader may do with it. */
export type GoSvcQualitySample = Sample &
  Required<SampleRules> & {
    /** The finished job its strings are from. */
    checkedJobId: string;
    checkedJobTitle: string;
    canCheck: boolean;
    canManage: boolean;
  };

/** The samples of a finished job, the newest of each language, and what can be started. */
export type GoSvcQualitySamples = {
  samples: GoSvcQualitySample[];
  choices: SampleChoice[];
  reviewers: Person[];
  translator: Person | null;
  canManage: boolean;
};

export type GoSvcBulkJobActionBody =
  | {
      action: "update";
      jobIds: string[];
      changes: {
        ownerWorkosUserId?: string | null;
        ownerTeamId?: string;
        dueAt?: string | null;
        urgent?: boolean;
      };
    }
  | { action: "cancel"; jobIds: string[]; cascade?: boolean }
  | { action: "delete"; jobIds: string[] };

export type GoSvcBulkJobActionResult = {
  id: string;
  outcome: "updated" | "cancelled" | "deleted" | "failed";
  error?: string;
  /** With a cascading cancel: the later jobs cancelled with this one. */
  cancelledLaterJobIds?: string[];
};

/** A task after it was claimed, given back, handed out or given to an audience. */
export type GoSvcTaskOwner = { id: string; ownerUserId: string | null };

export type GoSvcTaskAudienceRole =
  | "admin"
  | "localization_manager"
  | "developer"
  | "reviewer"
  | "translator";

export type GoSvcTaskAudienceBody = {
  mode: "direct" | "claim" | "auto";
  strategy?: "least_busy" | "round_robin" | "first";
  assignees: Array<
    | { kind: "user"; userId: string; roles?: GoSvcTaskAudienceRole[] | null }
    | { kind: "team"; teamId: string; roles?: GoSvcTaskAudienceRole[] | null }
  >;
  claimWithinHours?: number | null;
};

/** A task after a manager set, or cleared, the task it comes after. */
export type GoSvcTaskAfter = {
  id: string;
  afterJobId: string | null;
  /** `queued` while it waits for an unfinished task, `waiting_for_review` once open. */
  status: "queued" | "waiting_for_review";
};

/** An open job of the task's project the task may come after. */
export type GoSvcTaskAfterCandidate = {
  id: string;
  kind: string;
  status: string;
  title: string | null;
  taskStep: string | null;
  targetLocales: string[];
};

/** Files of a native project whose strings are split between several people by words. */
export type GoSvcSplitJobsBody = {
  kind: "translation" | "proofread";
  title: string;
  description?: string;
  /** Stored file ids. */
  fileIds: string[];
  targetLocales: string[];
  scope: "all" | "untranslated" | "unapproved";
  /** Two or more people, by user id. Each gets one part, in this order. */
  assigneeUserIds: string[];
  /** Adds a proofread task after each part of a translation. */
  reviewStep: boolean;
  reviewerUserId?: string;
  dueAt?: string;
  branch?: string;
};

/** One job of a split: a person's part, or the review after it. */
export type GoSvcSplitJob = { id: string; title: string; stringCount: number; wordCount: number };

/** A file for the people who do a job to read. It is not translated. */
export type GoSvcJobReferenceFile = {
  id: string;
  filename: string;
  contentType: string;
  byteSize: number;
  addedAt: string;
  /** Null for a vendor, and when the person has left. */
  addedBy: { userId: string; name: string; avatarUrl: string | null } | null;
  canRemove: boolean;
  /**
   * The people on the job who haven't opened the file, then everyone who has, the latest first.
   * Null for people who may not manage the job. An older go-svc leaves it out.
   */
  opens?:
    | {
        userId: string;
        name: string;
        avatarUrl: string | null;
        onJob: boolean;
        openedAt: string | null;
      }[]
    | null;
};

/** What managers tell each other about a job. Only managers may ask for it. */
export type GoSvcJobManagerNote = {
  /** Empty when the job has no note. */
  text: string;
  /** What the next save sends as `baseVersion`. */
  version: number;
  updatedAt: string | null;
  updatedBy: { userId: string; name: string; avatarUrl: string | null } | null;
};

export type GoSvcJobCommentPerson = {
  userId: string;
  /** Null for a vendor when the person has only an email address. */
  name: string | null;
  avatarUrl: string | null;
};

export type GoSvcJobComment = {
  id: string;
  /** The first comment of the thread, and null for that one. */
  parentId: string | null;
  body: string;
  author: GoSvcJobCommentPerson | null;
  mentionedUserIds: string[];
  createdAt: string;
  editedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
};

/** What people write on a job of ours, from old to new. */
export type GoSvcJobComments = {
  comments: GoSvcJobComment[];
  /** Whom a comment can mention because of this job: whoever has it, and who wrote here. */
  people: GoSvcJobCommentPerson[];
};

export class GoSvcJobApi {
  constructor(private readonly request: GoSvcRequest) {}

  /** Server-only workflow bridge; lifecycle gates and accompanying writes share one transaction. */
  transitionWorkflow<T>(
    input: {
      organizationId: string;
      runId: string;
      nodeId: string;
      jobId: string;
      expectedVersion?: number;
      expectedStatus?: string;
      transition: string;
      ownerWorkosUserId?: string;
      title?: string;
      dueAt?: string;
      outputs?: unknown;
      errors?: unknown;
      auditNote?: string;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: T }>("/internal/workflows/job-transition", {
      ...options,
      method: "POST",
      body: input,
    });
  }

  list<T>(
    organizationSlug: string,
    query: GoSvcJobListQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ jobs: T[] }>(orgPath(organizationSlug, "jobs"), {
      query,
      ...options,
    });
  }

  listProject<T>(
    organizationSlug: string,
    projectId: string,
    query: GoSvcJobListQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ jobs: T[] }>(
      orgPath(organizationSlug, "projects", projectId, "jobs"),
      { query, ...options },
    );
  }

  /**
   * The words, progress and open comments of up to 100 jobs. Jobs of a TMS, jobs without strings and
   * jobs the reader can't open are left out.
   */
  numbers(organizationSlug: string, jobIds: readonly string[], options: GoSvcRequestOptions = {}) {
    return this.request.json<{ numbers: GoSvcJobNumbers[] }>(
      orgPath(organizationSlug, "jobs", "numbers"),
      { ...options, query: { job: [...jobIds] } },
    );
  }

  /** Makes one task for each person, on their part of the files' strings. All or none are made. */
  createSplit(
    organizationSlug: string,
    projectId: string,
    body: GoSvcSplitJobsBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ jobs: GoSvcSplitJob[]; skippedStringCount: number }>(
      orgPath(organizationSlug, "projects", projectId, "jobs"),
      { method: "POST", body: { ...body, splitByWords: true }, ...options },
    );
  }

  get<T>(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ job: T }>(orgPath(organizationSlug, "jobs", jobId), options);
  }

  /**
   * Puts a failed or stuck translation job back in the queue. With `scope: "remaining"` only the
   * languages that did not finish run, refused with `job_languages_finished` when all did.
   */
  retry<T>(
    organizationSlug: string,
    jobId: string,
    query: { scope?: "remaining" } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: T; retriedLocales?: string[] }>(
      orgPath(organizationSlug, "jobs", jobId, "retry"),
      { method: "POST", query: query.scope ? { scope: query.scope } : {}, ...options },
    );
  }

  markFailed<T>(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ job: T }>(orgPath(organizationSlug, "jobs", jobId, "mark-failed"), {
      method: "POST",
      ...options,
    });
  }

  /** Cancels a job. `cascade` also cancels every unfinished job that comes after it. */
  cancel<T>(
    organizationSlug: string,
    jobId: string,
    query: { cascade?: boolean } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: T; cancelledLaterJobIds?: string[] }>(
      orgPath(organizationSlug, "jobs", jobId, "cancel"),
      { method: "POST", query: query.cascade ? { cascade: "true" } : {}, ...options },
    );
  }

  /**
   * Marks a task for people done. Refused with `open_queries` until the person acknowledges the
   * open queries on its languages, with `qa_must_fix_findings` while must-fix findings are open,
   * and with `untranslated_strings` while some of its strings have no translation. A reviewer or
   * manager finishes it anyway with `completeWithUntranslated`, which anyone else is refused
   * (`untranslated_override_forbidden`).
   */
  markDone<T>(
    organizationSlug: string,
    jobId: string,
    query: { acknowledgeOpenQueries?: boolean; completeWithUntranslated?: boolean } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: T }>(orgPath(organizationSlug, "jobs", jobId, "mark-done"), {
      method: "POST",
      query: {
        ...(query.acknowledgeOpenQueries ? { acknowledgeOpenQueries: "true" } : {}),
        ...(query.completeWithUntranslated ? { completeWithUntranslated: "true" } : {}),
      },
      ...options,
    });
  }

  /**
   * Puts back the translations that a finished native job saved, in all its languages or in one, and
   * waits until it is done. Refused with `job_active` while the job runs, and with `nothing_to_undo`
   * when it saved none. One that failed part way may have put some back, and can be run again.
   */
  undoTranslationsAndWait(
    organizationSlug: string,
    jobId: string,
    body: { targetLocale?: string } = {},
    options: RunOperationOptions = {},
  ) {
    return runOperation<GoSvcUndoneTranslations>(
      this.request,
      organizationSlug,
      orgPath(organizationSlug, "jobs", jobId, "undo-translations"),
      body,
      options,
    );
  }

  /**
   * Puts a task that was marked done back to open, for a manager or the job's creator. An opened
   * step after it waits again (`requeuedLaterJobIds`); one that is finished or cancelled refuses
   * the reopen with `later_step_finished`.
   */
  reopen<T>(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ job: T; requeuedLaterJobIds?: string[] }>(
      orgPath(organizationSlug, "jobs", jobId, "reopen"),
      { method: "POST", ...options },
    );
  }

  /** A job's reference files, for anyone who may open its page. */
  listReferenceFiles(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ files: GoSvcJobReferenceFile[] }>(
      orgPath(organizationSlug, "jobs", jobId, "reference-files"),
      options,
    );
  }

  /** A short-lived link to one of a job's reference files. */
  referenceFileDownloadUrl(organizationSlug: string, jobId: string, fileId: string) {
    return this.request.json<GoSvcStoredFileDownload>(
      orgPath(organizationSlug, "jobs", jobId, "reference-files", fileId, "download-url"),
    );
  }

  /** Puts one uploaded file on jobs of a native project, and on the steps linked to them. */
  addReferenceFile(
    organizationSlug: string,
    projectId: string,
    body: { uploadId: string; jobIds: readonly string[] },
  ) {
    return this.request.json<{
      file: Pick<GoSvcJobReferenceFile, "id" | "filename" | "contentType" | "byteSize">;
    }>(orgPath(organizationSlug, "projects", projectId, "job-reference-files"), {
      method: "POST",
      body,
    });
  }

  /** Takes a reference file off a job and the steps linked to it. */
  async removeReferenceFile(organizationSlug: string, jobId: string, fileId: string) {
    await this.request.empty(orgPath(organizationSlug, "jobs", jobId, "reference-files", fileId), {
      method: "DELETE",
    });
  }

  /** A native job's note for managers. Refused for everyone else. */
  managerNote(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ note: GoSvcJobManagerNote }>(
      orgPath(organizationSlug, "jobs", jobId, "manager-note"),
      options,
    );
  }

  /**
   * Saves the note for managers; an empty text removes it. Refused with `manager_note_changed`
   * when another manager saved after `baseVersion`.
   */
  saveManagerNote(
    organizationSlug: string,
    jobId: string,
    body: { text: string; baseVersion: number },
  ) {
    return this.request.json<{ note: GoSvcJobManagerNote }>(
      orgPath(organizationSlug, "jobs", jobId, "manager-note"),
      { method: "PUT", body },
    );
  }

  /**
   * The comments on a native job, for anyone who may open its page. `/jobs/{id}/comments` is for
   * the comments of a connected TMS.
   */
  comments(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<GoSvcJobComments>(
      orgPath(organizationSlug, "jobs", jobId, "job-comments"),
      options,
    );
  }

  /** Writes a comment, or a reply to the first comment of a thread. */
  addComment(
    organizationSlug: string,
    jobId: string,
    body: { body: string; parentId: string | null; mentionedUserIds: string[] },
  ) {
    return this.request.json<GoSvcJobComments>(
      orgPath(organizationSlug, "jobs", jobId, "job-comments"),
      { method: "POST", body },
    );
  }

  /** For the person who wrote it. */
  editComment(
    organizationSlug: string,
    jobId: string,
    commentId: string,
    body: { body: string; mentionedUserIds: string[] },
  ) {
    return this.request.json<GoSvcJobComments>(
      orgPath(organizationSlug, "jobs", jobId, "job-comments", commentId),
      { method: "PATCH", body },
    );
  }

  /** For the person who wrote it and managers. The replies to a first comment go with it. */
  deleteComment(organizationSlug: string, jobId: string, commentId: string) {
    return this.request.json<GoSvcJobComments>(
      orgPath(organizationSlug, "jobs", jobId, "job-comments", commentId),
      { method: "DELETE" },
    );
  }

  /** The quality checks of a finished job. For a check's own job, that one check. */
  qualitySamples(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<GoSvcQualitySamples>(
      orgPath(organizationSlug, "jobs", jobId, "quality-samples"),
      options,
    );
  }

  /** `title` names the reviewer's job; `jobTitle` is what the page calls the checked one. */
  startQualitySample(
    organizationSlug: string,
    jobId: string,
    body: StartSampleValues & { title: string; jobTitle: string },
  ) {
    return this.request.json<GoSvcQualitySamples>(
      orgPath(organizationSlug, "jobs", jobId, "quality-samples"),
      { method: "POST", body },
    );
  }

  /** One check with its strings. Here and below, `jobId` is the check's own job. */
  qualitySample(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ sample: GoSvcQualitySample; strings: SampleString[] }>(
      orgPath(organizationSlug, "jobs", jobId, "quality-sample"),
      options,
    );
  }

  async checkSampleString(organizationSlug: string, jobId: string, stringId: string) {
    await this.request.json<{ checked: true }>(
      orgPath(organizationSlug, "jobs", jobId, "quality-sample", "strings", stringId, "checked"),
      { method: "POST" },
    );
  }

  async markSampleError(
    organizationSlug: string,
    jobId: string,
    stringId: string,
    body: Omit<SampleError, "id" | "spanStart" | "spanEnd"> & {
      spanStart?: number;
      spanEnd?: number;
    },
  ) {
    const { error } = await this.request.json<{ error: SampleError }>(
      orgPath(organizationSlug, "jobs", jobId, "quality-sample", "strings", stringId, "errors"),
      { method: "POST", body },
    );
    return error;
  }

  async removeSampleError(organizationSlug: string, jobId: string, errorId: string) {
    await this.request.json<{ deleted: true }>(
      orgPath(organizationSlug, "jobs", jobId, "quality-sample", "errors", errorId),
      { method: "DELETE" },
    );
  }

  /** Refused with `quality_sample_unchecked` while strings are left and it can still pass. */
  async finishQualitySample(organizationSlug: string, jobId: string) {
    await this.request.json<{ finished: true }>(
      orgPath(organizationSlug, "jobs", jobId, "quality-sample", "finish"),
      { method: "POST" },
    );
  }

  /** `title` names the proofread task that `rest` makes. */
  async actOnQualitySample(
    organizationSlug: string,
    jobId: string,
    body: { action: SampleAction; title?: string },
  ) {
    await this.request.json<GoSvcQualitySamples>(
      orgPath(organizationSlug, "jobs", jobId, "quality-sample", "actions"),
      { method: "POST", body },
    );
  }

  /** Who the job can be given to: any active member for a task on a file (`job-owner.ts`). */
  assignableOwners<T>(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ members: T[] }>(
      orgPath(organizationSlug, "jobs", jobId, "assignable-owners"),
      options,
    );
  }

  /** A job's progress log. `includeDetails` adds the changes people made to its fields, and undos. */
  listEvents(
    organizationSlug: string,
    jobId: string,
    options: GoSvcRequestOptions & { includeDetails?: boolean } = {},
  ) {
    const { includeDetails, ...requestOptions } = options;
    return this.request.json<{ events: JobEventRecord[]; names?: JobEventNames }>(
      orgPath(organizationSlug, "jobs", jobId, "events"),
      {
        ...(includeDetails ? { query: { include: ["details", "undone"] } } : {}),
        ...requestOptions,
      },
    );
  }

  getProject<T>(
    organizationSlug: string,
    projectId: string,
    jobId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: T }>(
      orgPath(organizationSlug, "projects", projectId, "jobs", jobId),
      options,
    );
  }

  status<T>(
    organizationSlug: string,
    projectId: string,
    jobId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: T }>(
      orgPath(organizationSlug, "projects", projectId, "jobs", jobId, "status"),
      options,
    );
  }

  /** One action on many jobs from the jobs list; each job succeeds or fails on its own. */
  bulk(organizationSlug: string, body: GoSvcBulkJobActionBody, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ jobs: GoSvcBulkJobActionResult[] }>(
      orgPath(organizationSlug, "jobs", "bulk"),
      { method: "POST", body, ...options },
    );
  }

  /** Changes who a task is for (`task-audience.ts`). */
  setAudience(
    organizationSlug: string,
    jobId: string,
    body: GoSvcTaskAudienceBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: GoSvcTaskOwner }>(
      orgPath(organizationSlug, "jobs", jobId, "audience"),
      { method: "PUT", body, ...options },
    );
  }

  /**
   * Sets the task a task comes after, or clears it with null. The task waits while that task is
   * unfinished and is open otherwise. Refused with `after_job_cycle` when that task already comes
   * after this one, `after_job_not_open` when it is failed or cancelled, and
   * `after_job_unsupported` for a task that cannot wait (only proofread and edit tasks can).
   */
  setAfter(
    organizationSlug: string,
    jobId: string,
    body: { afterJobId: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: GoSvcTaskAfter }>(
      orgPath(organizationSlug, "jobs", jobId, "after"),
      { method: "PUT", body, ...options },
    );
  }

  /**
   * Marks an unfinished job as urgent or not, for a manager or its creator. With `sourceFileId`,
   * only that file of a job on chosen strings.
   */
  setUrgent<T>(
    organizationSlug: string,
    jobId: string,
    body: { urgent: boolean; sourceFileId?: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: T }>(orgPath(organizationSlug, "jobs", jobId, "urgent"), {
      method: "PUT",
      body,
      ...options,
    });
  }

  /**
   * Takes failed jobs off "Needs your attention" for the whole workspace, or brings them back, for
   * a manager or the job's creator. The jobs stay failed, and a retry that fails shows again.
   */
  setFailuresDismissed(
    organizationSlug: string,
    jobIds: string[],
    dismissed: boolean,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ jobs: GoSvcBulkJobActionResult[] }>(
      orgPath(organizationSlug, "jobs", "failures", "dismissed"),
      { method: "PUT", body: { jobIds, dismissed }, ...options },
    );
  }

  /** The open jobs of the task's project it may come after, without loops. */
  afterCandidates(
    organizationSlug: string,
    jobId: string,
    query: { q?: string; limit?: number } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ jobs: GoSvcTaskAfterCandidate[] }>(
      orgPath(organizationSlug, "jobs", jobId, "after-candidates"),
      { query, ...options },
    );
  }

  /** A vendor team's manager hands a task of the team to a person in it, or back to the team. */
  handOut(
    organizationSlug: string,
    jobId: string,
    body: { ownerUserId: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: GoSvcTaskOwner }>(
      orgPath(organizationSlug, "jobs", jobId, "hand-out"),
      { method: "POST", body, ...options },
    );
  }

  claim(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ job: GoSvcTaskOwner }>(
      orgPath(organizationSlug, "jobs", jobId, "claim"),
      { method: "POST", ...options },
    );
  }

  release(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ job: GoSvcTaskOwner }>(
      orgPath(organizationSlug, "jobs", jobId, "release"),
      { method: "POST", ...options },
    );
  }

  /** The owner of a task says they will do it. */
  accept(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ job: GoSvcTaskOwner }>(
      orgPath(organizationSlug, "jobs", jobId, "accept"),
      { method: "POST", ...options },
    );
  }

  /** Someone says no to a task given to them, or to one they could claim. */
  decline(
    organizationSlug: string,
    jobId: string,
    body: { reason?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: GoSvcTaskOwner }>(
      orgPath(organizationSlug, "jobs", jobId, "decline"),
      { method: "POST", body, ...options },
    );
  }

  /** Adds chosen strings to an open key job. */
  addKeys(
    organizationSlug: string,
    projectId: string,
    jobId: string,
    body: { stringIds: string[] },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ added: number }>(
      orgPath(organizationSlug, "projects", projectId, "jobs", jobId, "keys"),
      { method: "POST", body, ...options },
    );
  }
}
