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
import { randomUUID } from "node:crypto";

import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type { IssueNotificationPayload } from "@/lib/database/schema/issue-sheet";
import type { JobChangeEventRecord } from "@/lib/job-change-events/job-change-events-contract";
import { createLogger } from "@/lib/log";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";
import { issueNotificationService } from "@/lib/projects/issue-sheet/issue-notification-service";

import { vendorTeamMemberSql } from "@/lib/workos/vendor-membership";

import { readJobTargetLocales } from "./job-target-locales";
import { taskStepOfJob } from "./person-task";
import { listEligibleTaskOwnerIds, unclaimedTaskWhere } from "./task-audience";
import { countTaskWords } from "./task-size";

const logger = createLogger("job-notifications");

/** A task due within this window gets a "due soon" reminder. */
export const JOB_DUE_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Overdue tasks older than this are left alone; nobody needs a reminder that late. */
const JOB_OVERDUE_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const DUE_SWEEP_LIMIT = 500;
const OPEN_JOB_STATUSES = ["queued", "running", "waiting_for_review"] as const;

export type JobNotificationSnapshot = {
  id: string;
  organizationId: string;
  projectId: string | null;
  kind: string;
  status: string;
  ownerUserId: string | null;
  createdByUserId: string | null;
  assigneeType: "user" | "agent" | null;
  dueAt: Date | null;
  isUrgent?: boolean;
  urgentSourceFileIds?: string[];
  inputPayload: unknown;
  /** The job this task waits for; set on a task that opens when an earlier one ends. */
  afterJobId?: string | null;
  /** `claim` for a task anyone in its audience can take (`task-audience.ts`). */
  assignmentMode?: "direct" | "claim" | "auto";
  /**
   * Who made the task: its creator, or the author of the workflow that made it. Falls back to
   * `createdByUserId` when not read.
   */
  makerUserId?: string | null;
  /** The change opened a done task again because a sample of it failed (`quality_samples`). */
  sentBackByCheck?: boolean;
};

export type JobNotificationDecision =
  | {
      type:
        | "job_assigned"
        | "job_ready_for_review"
        | "job_opened"
        | "job_due_changed"
        | "job_marked_urgent";
      recipientUserId: string;
      actorUserId: string | null;
      dedupeKey: string;
    }
  | {
      /** A task for people was marked done or cancelled. */
      type: "job_completed" | "job_cancelled";
      recipientUserIds: string[];
      /** The task has no maker to tell, so the workspace's localization managers hear instead. */
      tellLocalizationManagers: boolean;
      actorUserId: string | null;
      dedupeKey: string;
    }
  | {
      /** A job ended with an error. */
      type: "job_failed";
      recipientUserIds: string[];
      tellLocalizationManagers: false;
      actorUserId: null;
      dedupeKey: string;
    };

/** Statuses that end a task for people and tell the people who wait on it. */
const ENDED_TASK_NOTIFICATIONS = {
  succeeded: "job_completed",
  cancelled: "job_cancelled",
} as const;

function endedTaskNotificationType(status: string | null | undefined) {
  return status === "succeeded" || status === "cancelled" ? ENDED_TASK_NOTIFICATIONS[status] : null;
}

function isOpenStatus(status: string): boolean {
  return (OPEN_JOB_STATUSES as readonly string[]).includes(status);
}

/**
 * Who a job change should tell, if anyone. Assignment tells the new owner unless they created
 * the job for themselves. A job reaching review tells its owner; a task that waited for an earlier
 * one tells its owner it is open, so they can start; a new due date, or a mark as urgent, tells the
 * owner of an open task for people. Agent jobs, finished jobs and workspace-level jobs tell nobody. The event id is in
 * the dedupe key, so a replayed event is a no-op while assigning someone again later notifies them
 * again. An unassignment (no assignee on the event) tells nobody.
 *
 * A task for people that is marked done or cancelled tells its maker, or the localization
 * managers when it has none; a cancelled one also tells its owner. Whoever did it is not told.
 * A done task that a send back of a string opened again tells nobody: its owner was sent the
 * string. One that a failed quality check sent back is given to its owner again.
 *
 * A job that fails tells whoever started it, or the author of the workflow that did.
 */
export function decideJobChangeNotification(
  event: Pick<JobChangeEventRecord, "id" | "type" | "fromStatus" | "toStatus" | "actorUserId"> &
    Partial<Pick<JobChangeEventRecord, "assigneeType">>,
  job: JobNotificationSnapshot,
): JobNotificationDecision | null {
  if (event.type === "job.status_changed") {
    const ended = decideEndedTaskNotification(event, job);
    if (ended !== undefined) {
      return ended;
    }
    if (event.toStatus === "failed") {
      return decideFailedJobNotification(event, job);
    }
  }

  if (!job.projectId || !job.ownerUserId || !isOpenStatus(job.status)) {
    return null;
  }

  if (event.type === "job.due_date_changed") {
    if (taskStepOfJob(job) === null || event.actorUserId === job.ownerUserId) return null;
    return {
      type: "job_due_changed",
      recipientUserId: job.ownerUserId,
      actorUserId: event.actorUserId ?? null,
      dedupeKey: `job_due_changed:${job.id}:${event.id}`,
    };
  }

  if (event.type === "job.urgency_changed") {
    if (taskStepOfJob(job) === null || event.actorUserId === job.ownerUserId) return null;
    if (!job.isUrgent && !job.urgentSourceFileIds?.length) return null;
    return {
      type: "job_marked_urgent",
      recipientUserId: job.ownerUserId,
      actorUserId: event.actorUserId ?? null,
      dedupeKey: `job_marked_urgent:${job.id}:${event.id}`,
    };
  }

  if (event.type === "job.created" || event.type === "job.assignee_changed") {
    // Taking the owner off tells nobody. The job's current owner may be whoever it went to next
    // (an `auto` task given back), and that assignment is its own event.
    if (event.type === "job.assignee_changed" && event.assigneeType === null) return null;
    if (job.assigneeType === "agent") return null;
    const actorUserId =
      event.actorUserId ?? (event.type === "job.created" ? job.createdByUserId : null);
    // Nobody is told about a task they gave themselves.
    if (actorUserId && actorUserId === job.ownerUserId) return null;
    return {
      type: "job_assigned",
      recipientUserId: job.ownerUserId,
      actorUserId,
      dedupeKey: `job_assigned:${job.id}:${job.ownerUserId}:${event.id}`,
    };
  }

  if (
    event.type === "job.status_changed" &&
    event.toStatus === "waiting_for_review" &&
    event.fromStatus !== "waiting_for_review" &&
    job.status === "waiting_for_review"
  ) {
    // A done task opened again by a reviewer's send back (go-svc `editor-cat-send-back.go`): its
    // owner already has the `sent_back` notification about the string, so this tells nobody.
    if (event.fromStatus === "succeeded" && job.kind !== "review") {
      if (!job.sentBackByCheck || event.actorUserId === job.ownerUserId) return null;
      return {
        type: "job_assigned",
        recipientUserId: job.ownerUserId,
        actorUserId: event.actorUserId ?? null,
        dedupeKey: `job_assigned:${job.id}:${job.ownerUserId}:${event.id}`,
      };
    }
    // A waiting task opens from queued (`waiting-task.ts`): nothing is waiting for review yet,
    // the earlier task just ended.
    if (event.fromStatus === "queued" && job.afterJobId) {
      return {
        type: "job_opened",
        recipientUserId: job.ownerUserId,
        actorUserId: null,
        dedupeKey: `job_opened:${job.id}:${event.id}`,
      };
    }
    return {
      type: "job_ready_for_review",
      recipientUserId: job.ownerUserId,
      actorUserId: null,
      dedupeKey: `job_ready_for_review:${job.id}:${event.id}`,
    };
  }

  return null;
}

/**
 * The notice for a task for people that was just marked done or cancelled, null when nobody is
 * to be told, or undefined when the change did not end a task. Reads the job as it is now, so a
 * change already overtaken tells nobody.
 */
function decideEndedTaskNotification(
  event: Pick<JobChangeEventRecord, "id" | "fromStatus" | "toStatus" | "actorUserId">,
  job: JobNotificationSnapshot,
): JobNotificationDecision | null | undefined {
  const type = endedTaskNotificationType(event.toStatus);
  if (!type || event.fromStatus === event.toStatus) {
    return undefined;
  }
  // A quality check is a person's task too, though it is no step of a translation.
  const isPersonsTask =
    taskStepOfJob(job) !== null || (job.kind === "review" && job.assigneeType === "user");
  if (!job.projectId || job.status !== event.toStatus || !isPersonsTask) {
    return null;
  }
  const actorUserId = event.actorUserId ?? null;
  const makerUserId = job.makerUserId === undefined ? job.createdByUserId : job.makerUserId;
  const recipients = new Set<string>();
  if (makerUserId) {
    recipients.add(makerUserId);
  }
  // Someone who was given the task hears that it was taken away; marking it done is their own
  // work or a reviewer's, which they see on the task.
  if (type === "job_cancelled" && job.ownerUserId) {
    recipients.add(job.ownerUserId);
  }
  if (actorUserId) {
    recipients.delete(actorUserId);
  }
  const tellLocalizationManagers = !makerUserId;
  if (recipients.size === 0 && !tellLocalizationManagers) {
    return null;
  }
  return {
    type,
    recipientUserIds: [...recipients],
    tellLocalizationManagers,
    actorUserId,
    dedupeKey: `${type}:${job.id}:${event.id}`,
  };
}

/** Null when the job was started again since, or nobody is known to have started it. */
function decideFailedJobNotification(
  event: Pick<JobChangeEventRecord, "id" | "fromStatus">,
  job: JobNotificationSnapshot,
): JobNotificationDecision | null {
  const makerUserId = job.makerUserId === undefined ? job.createdByUserId : job.makerUserId;
  if (!job.projectId || !makerUserId || job.status !== "failed" || event.fromStatus === "failed") {
    return null;
  }
  return {
    type: "job_failed",
    recipientUserIds: [makerUserId],
    tellLocalizationManagers: false,
    actorUserId: null,
    dedupeKey: `job_failed:${job.id}:${event.id}`,
  };
}

/**
 * Whether a change left an open task for people without its person, with nobody having decided so:
 * they were removed from the workspace (`releaseRemovedMemberTasks`), which records no actor.
 * Someone who takes a task off its owner by hand knows it, and is not told.
 */
export function isTaskLeftWithoutOwner(
  event: Pick<JobChangeEventRecord, "type" | "assigneeType" | "actorUserId">,
  job: Pick<
    JobNotificationSnapshot,
    "projectId" | "ownerUserId" | "status" | "kind" | "assigneeType" | "inputPayload"
  >,
): boolean {
  return (
    event.type === "job.assignee_changed" &&
    event.assigneeType === null &&
    !event.actorUserId &&
    Boolean(job.projectId) &&
    !job.ownerUserId &&
    isOpenStatus(job.status) &&
    taskStepOfJob(job) !== null
  );
}

/**
 * Whether a change makes an unclaimed task available to its audience: it was made open, it
 * opened after the task before it, or its owner gave it back. A waiting task is not announced
 * until it opens, though it can be claimed before.
 */
export function isTaskNewlyAvailable(
  event: Pick<JobChangeEventRecord, "type" | "fromStatus" | "toStatus">,
  job: Pick<JobNotificationSnapshot, "projectId" | "ownerUserId" | "status" | "assignmentMode">,
): boolean {
  if (!job.projectId || job.ownerUserId || job.assignmentMode !== "claim") return false;
  if (job.status !== "waiting_for_review") return false;
  switch (event.type) {
    case "job.created":
    case "job.assignee_changed":
      return true;
    case "job.status_changed":
      return event.toStatus === "waiting_for_review" && event.fromStatus !== "waiting_for_review";
    default:
      return false;
  }
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** The job's title, or its kind and languages when it has none. */
export function jobNotificationTitle(job: Pick<JobNotificationSnapshot, "kind" | "inputPayload">) {
  const title = readRecord(readRecord(job.inputPayload)?.metadata)?.title;
  if (typeof title === "string" && title.trim()) {
    return title.trim();
  }
  const kind = job.kind.replaceAll("_", " ");
  const label = `${kind.charAt(0).toUpperCase()}${kind.slice(1)} task`;
  const locales = readJobTargetLocales(job.inputPayload);
  return locales.length > 0 ? `${label} · ${locales.join(", ")}` : label;
}

function jobPayload(job: JobNotificationSnapshot): IssueNotificationPayload {
  return {
    issueTitle: jobNotificationTitle(job),
    projectId: job.projectId!,
    jobKind: job.kind,
    dueAt: job.dueAt?.toISOString() ?? null,
    targetLocales: readJobTargetLocales(job.inputPayload),
  };
}

/** For a task that is new to its reader, who decides on it by its size and its due date. */
async function newTaskPayload(
  job: JobNotificationSnapshot,
  database: DatabaseClient,
): Promise<IssueNotificationPayload> {
  const wordCount = await countTaskWords(job, database);
  return { ...jobPayload(job), ...(wordCount === null ? {} : { wordCount }) };
}

const NEW_TASK_NOTIFICATIONS: ReadonlySet<string> = new Set([
  "job_assigned",
  "job_ready_for_review",
  "job_opened",
]);

const jobSnapshotColumns = {
  id: schema.jobs.id,
  organizationId: schema.jobs.organizationId,
  projectId: schema.jobs.projectId,
  kind: schema.jobs.kind,
  status: schema.jobs.status,
  ownerUserId: schema.jobs.ownerUserId,
  createdByUserId: schema.jobs.createdByUserId,
  assigneeType: schema.jobs.assigneeType,
  dueAt: schema.jobs.dueAt,
  isUrgent: schema.jobs.isUrgent,
  urgentSourceFileIds: schema.jobs.urgentSourceFileIds,
  inputPayload: schema.jobs.inputPayload,
  afterJobId: schema.jobs.afterJobId,
  assignmentMode: schema.jobs.assignmentMode,
};

/** Events that can never tell anyone, decided from the event alone so the job is not read. */
export function isJobChangeEventSilent(
  event: Pick<JobChangeEventRecord, "type" | "toStatus" | "assigneeType">,
): boolean {
  switch (event.type) {
    case "job.created":
    case "job.assignee_changed":
    case "job.due_date_changed":
    case "job.urgency_changed":
      return event.assigneeType === "agent";
    case "job.status_changed":
      return (
        event.toStatus !== "waiting_for_review" &&
        event.toStatus !== "failed" &&
        endedTaskNotificationType(event.toStatus) === null
      );
    default:
      return true;
  }
}

/**
 * Notifies people about one job change from the outbox. Reads the job as it is now, so a change
 * already overtaken (reassigned again, finished) tells nobody about the stale state. Returns the
 * new notification ids; the caller sends their email in one batch.
 */
export async function notifyForJobChangeEvent(
  event: JobChangeEventRecord,
  database: DatabaseClient = db,
): Promise<string[]> {
  if (isJobChangeEventSilent(event)) {
    return [];
  }

  const [job] = await database
    .select({
      ...jobSnapshotColumns,
      makerUserId: taskMakerUserIdSql,
      // The check saves its outcome in the same transaction, just before it opens the task.
      sentBackByCheck: sql<boolean>`exists (
        select 1 from ${schema.qualitySamples} s
        join ${schema.jobChangeEvents} e on e.id = ${event.id}
        where s.checked_job_id = ${event.jobId} and s.outcome = 'sent_back'
          and e.occurred_at between s.acted_at and s.acted_at + interval '1 minute'
      )`,
    })
    .from(schema.jobs)
    .where(
      and(eq(schema.jobs.id, event.jobId), eq(schema.jobs.organizationId, event.organizationId)),
    )
    .limit(1);
  if (!job) {
    return [];
  }

  if (isTaskLeftWithoutOwner(event, job) && (await isTaskWithoutPeople(event, job, database))) {
    if (await wasAssignedSince(event, database)) {
      return [];
    }
    return notifyTaskHasNobody({ ...job, projectId: job.projectId! }, event.id, database);
  }

  if (isTaskNewlyAvailable(event, job)) {
    // Claimed and given back since: the give back has its own event, which tells everyone once.
    if (await wasAssignedSince(event, database)) {
      return [];
    }
    const recipients = await withAvailableTaskNotices(
      (
        await listEligibleTaskOwnerIds({
          organizationId: job.organizationId,
          jobId: job.id,
          database,
        })
      ).filter((userId) => userId !== event.actorUserId),
      database,
    );
    if (recipients.length === 0) {
      return [];
    }
    return issueNotificationService.notifyJob({
      organizationId: job.organizationId,
      projectId: job.projectId!,
      jobId: job.id,
      actorUserId: event.actorUserId ?? null,
      recipientUserIds: recipients,
      type: "job_available",
      dedupeKeyFor: (userId) => `job_available:${job.id}:${userId}:${event.id}`,
      payload: await newTaskPayload(job, database),
      deferEmail: true,
      database,
    });
  }

  const decision = decideJobChangeNotification(event, job);
  if (!decision) {
    return [];
  }
  // The job is read as it is now, so a creation handled after the job was given to someone tells
  // that person a second time. Their assignment's own event tells them, once.
  if (event.type === "job.created" && (await wasAssignedSince(event, database))) {
    return [];
  }

  if ("recipientUserIds" in decision) {
    const recipients = new Set(decision.recipientUserIds);
    if (decision.tellLocalizationManagers) {
      for (const userId of await listLocalizationManagerIds(job.organizationId, database)) {
        recipients.add(userId);
      }
    }
    return issueNotificationService.notifyJob({
      organizationId: job.organizationId,
      projectId: job.projectId!,
      jobId: job.id,
      actorUserId: decision.actorUserId,
      recipientUserIds: recipients,
      type: decision.type,
      dedupeKeyFor: () => decision.dedupeKey,
      payload: jobPayload(job),
      deferEmail: true,
      database,
    });
  }

  const payload = NEW_TASK_NOTIFICATIONS.has(decision.type)
    ? await newTaskPayload(job, database)
    : jobPayload(job);
  if (decision.type === "job_due_changed") {
    const known = await lastKnownDueDate(job.id, decision.recipientUserId, database);
    // Moved away and back, or several times at once: the owner already has this date.
    if (known && known.dueAt === payload.dueAt) {
      return [];
    }
    if (known) {
      payload.previousDueAt = known.dueAt;
    }
  }
  if (decision.type === "job_marked_urgent") {
    payload.urgent = job.isUrgent;
    payload.urgentFiles = await listUrgentFiles(job, database);
    if (!(await isNewlyUrgent(event, decision.recipientUserId, payload, database))) {
      return [];
    }
  }

  return issueNotificationService.notifyJob({
    organizationId: job.organizationId,
    projectId: job.projectId!,
    jobId: job.id,
    actorUserId: decision.actorUserId,
    recipientUserIds: [decision.recipientUserId],
    type: decision.type,
    dedupeKeyFor: () => decision.dedupeKey,
    payload,
    deferEmail: true,
    database,
  });
}

/**
 * The due date a person was last told a task has, from their newest notification about it, or null
 * when they were told nothing yet. A change event does not say what the date was before.
 */
async function lastKnownDueDate(
  jobId: string,
  userId: string,
  database: DatabaseClient,
): Promise<{ dueAt: string | null } | null> {
  const notifications = schema.issueNotifications;
  const [last] = await database
    .select({ payload: notifications.payload })
    .from(notifications)
    .where(
      and(
        eq(notifications.jobId, jobId),
        eq(notifications.recipientUserId, userId),
        // An answered query or a string sent back is about the task too, without its date.
        sql`jsonb_exists(${notifications.payload}, 'dueAt')`,
      ),
    )
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(1);
  return last ? { dueAt: last.payload.dueAt ?? null } : null;
}

/** Enough to name them in a notice. */
const URGENT_FILES_LIMIT = 100;

/** The files of a job marked as urgent that it still has strings of. */
async function listUrgentFiles(
  job: { id: string; urgentSourceFileIds: string[] },
  database: DatabaseClient,
): Promise<{ id: string; path: string }[]> {
  if (job.urgentSourceFileIds.length === 0) return [];
  return database
    .selectDistinct({
      id: schema.repositorySourceFiles.id,
      path: schema.repositorySourceFiles.sourcePath,
    })
    .from(schema.translationJobKeys)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.translationJobKeys.translationKeyId),
    )
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, schema.projectTranslationKeys.repositorySourceFileId),
    )
    .where(
      and(
        eq(schema.translationJobKeys.jobId, job.id),
        inArray(schema.repositorySourceFiles.id, job.urgentSourceFileIds),
        eq(schema.projectTranslationKeys.isHidden, false),
      ),
    )
    .orderBy(schema.repositorySourceFiles.id)
    .limit(URGENT_FILES_LIMIT);
}

/**
 * Whether the reader was not told yet that this much of the task is urgent. Taking a mark off tells
 * nobody, so after that the same mark is news again.
 */
async function isNewlyUrgent(
  event: Pick<JobChangeEventRecord, "id" | "jobId" | "occurredAt">,
  userId: string,
  { urgent, urgentFiles = [] }: Pick<IssueNotificationPayload, "urgent" | "urgentFiles">,
  database: DatabaseClient,
): Promise<boolean> {
  if (!urgent && urgentFiles.length === 0) return false;
  const notifications = schema.issueNotifications;
  const [last] = await database
    .select({ payload: notifications.payload, createdAt: notifications.createdAt })
    .from(notifications)
    .where(
      and(
        eq(notifications.jobId, event.jobId),
        eq(notifications.recipientUserId, userId),
        eq(notifications.type, "job_marked_urgent"),
      ),
    )
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(1);
  if (!last) return true;
  const known = new Set(last.payload.urgentFiles?.map((file) => file.id));
  if ((urgent && !last.payload.urgent) || urgentFiles.some((file) => !known.has(file.id))) {
    return true;
  }
  const events = schema.jobChangeEvents;
  const [changedBetween] = await database
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        eq(events.jobId, event.jobId),
        eq(events.type, "job.urgency_changed"),
        gte(events.occurredAt, last.createdAt),
        lt(events.occurredAt, event.occurredAt),
      ),
    )
    .limit(1);
  return changedBetween !== undefined;
}

/**
 * Whether nobody could take a task its person left: it was theirs alone, or nobody else in its
 * audience is eligible. An `auto` task is given out again when it is open or opens, which tells
 * people itself (`notifyTaskNobodyCouldTake`), also just before this when it became a `claim` task.
 */
async function isTaskWithoutPeople(
  event: Pick<JobChangeEventRecord, "occurredAt">,
  job: JobNotificationSnapshot,
  database: DatabaseClient,
): Promise<boolean> {
  if (job.assignmentMode === "auto") {
    return false;
  }
  if (job.assignmentMode !== "claim") {
    return true;
  }
  const eligible = await listEligibleTaskOwnerIds({
    organizationId: job.organizationId,
    jobId: job.id,
    database,
  });
  if (eligible.length > 0) {
    return false;
  }
  const [told] = await database
    .select({ id: schema.issueNotifications.id })
    .from(schema.issueNotifications)
    .where(
      and(
        eq(schema.issueNotifications.jobId, job.id),
        eq(schema.issueNotifications.type, "job_unclaimed"),
        gte(schema.issueNotifications.createdAt, event.occurredAt),
      ),
    )
    .limit(1);
  return told === undefined;
}

/** Whether the job was given to someone, or taken off them, after this event. */
async function wasAssignedSince(
  event: Pick<JobChangeEventRecord, "id" | "jobId" | "organizationId" | "occurredAt">,
  database: DatabaseClient,
) {
  const [later] = await database
    .select({ id: schema.jobChangeEvents.id })
    .from(schema.jobChangeEvents)
    .where(
      and(
        eq(schema.jobChangeEvents.organizationId, event.organizationId),
        eq(schema.jobChangeEvents.jobId, event.jobId),
        eq(schema.jobChangeEvents.type, "job.assignee_changed"),
        // The event's own time as stored: a JavaScript date drops the microseconds, so a change
        // earlier in the same millisecond, or the event itself, would look later.
        gt(
          schema.jobChangeEvents.occurredAt,
          sql`coalesce(
            (select self.occurred_at from job_change_events self where self.id = ${event.id}),
            ${event.occurredAt.toISOString()}::timestamptz
          )`,
        ),
      ),
    )
    .limit(1);
  return later !== undefined;
}

/** "Due soon" before the due date, "overdue" after it; once per due date. */
export function decideJobDueReminder(
  job: Pick<JobNotificationSnapshot, "id" | "dueAt">,
  now: Date,
): { type: "job_due_soon" | "job_overdue"; dedupeKey: string } | null {
  if (!job.dueAt) return null;
  const dueMs = job.dueAt.getTime();
  if (dueMs > now.getTime() + JOB_DUE_SOON_WINDOW_MS) return null;
  if (dueMs < now.getTime() - JOB_OVERDUE_LOOKBACK_MS) return null;
  const type = dueMs > now.getTime() ? "job_due_soon" : "job_overdue";
  return { type, dedupeKey: `${type}:${job.id}:${dueMs}` };
}

/**
 * Reminds owners of open tasks that are due within a day or are overdue. An overdue one also tells
 * its maker, or the localization managers when it has none, that its owner is late. Safe to run
 * often: each due date reminds once per kind, and a new due date reminds again.
 */
export async function runJobDueReminderSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
}): Promise<{ considered: number; notified: number }> {
  const now = input?.now ?? new Date();
  const database = input?.database ?? db;

  const jobs = await database
    .select({ ...jobSnapshotColumns, makerUserId: taskMakerUserIdSql })
    .from(schema.jobs)
    .where(
      and(
        isNotNull(schema.jobs.ownerUserId),
        isNotNull(schema.jobs.projectId),
        inArray(schema.jobs.status, [...OPEN_JOB_STATUSES]),
        or(isNull(schema.jobs.assigneeType), eq(schema.jobs.assigneeType, "user")),
        lte(schema.jobs.dueAt, new Date(now.getTime() + JOB_DUE_SOON_WINDOW_MS)),
        gte(schema.jobs.dueAt, new Date(now.getTime() - JOB_OVERDUE_LOOKBACK_MS)),
      ),
    )
    .orderBy(schema.jobs.dueAt)
    .limit(DUE_SWEEP_LIMIT);

  const notificationIds: string[] = [];
  for (const job of jobs) {
    const reminder = decideJobDueReminder(job, now);
    if (!reminder || !job.ownerUserId) continue;
    try {
      const ids = await issueNotificationService.notifyJob({
        organizationId: job.organizationId,
        projectId: job.projectId!,
        jobId: job.id,
        actorUserId: null,
        recipientUserIds: [job.ownerUserId],
        type: reminder.type,
        dedupeKeyFor: () => reminder.dedupeKey,
        payload: jobPayload(job),
        deferEmail: true,
        database,
      });
      notificationIds.push(...ids);
      if (reminder.type === "job_overdue") {
        notificationIds.push(
          ...(await notifyTaskIsLate({ ...job, projectId: job.projectId! }, database)),
        );
      }
    } catch (error) {
      logger.warn(
        { jobId: job.id, error: error instanceof Error ? error.name : "unknown" },
        "job due reminder failed",
      );
    }
  }

  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { considered: jobs.length, notified: notificationIds.length };
}

const HOUR_MS = 60 * 60 * 1000;
/** A workspace with more localization managers tells the first this many. */
const MAX_UNCLAIMED_MANAGER_RECIPIENTS = 50;

/**
 * Why an unclaimed task needs someone to step in, if it does: nobody claimed it within the hours
 * its creator set, or it is due within a day. Once per task for the first, once per due date for
 * the second.
 */
export function decideUnclaimedTaskReminder(
  job: {
    id: string;
    dueAt: Date | null;
    claimWithinHours: number | null;
    openedAt: Date | null;
    /** The `due_soon` reminder for the current due date has been sent. */
    dueReminderSent?: boolean;
    /** The `claim_window` reminder has been sent. */
    claimWindowReminderSent?: boolean;
  },
  now: Date,
): { reason: "claim_window" | "due_soon"; dedupeKey: string } | null {
  if (job.dueAt && !job.dueReminderSent) {
    const dueMs = job.dueAt.getTime();
    if (
      dueMs <= now.getTime() + JOB_DUE_SOON_WINDOW_MS &&
      dueMs >= now.getTime() - JOB_OVERDUE_LOOKBACK_MS
    ) {
      return { reason: "due_soon", dedupeKey: `job_unclaimed:due:${job.id}:${dueMs}` };
    }
  }
  if (job.claimWithinHours && job.openedAt && !job.claimWindowReminderSent) {
    if (job.openedAt.getTime() + job.claimWithinHours * HOUR_MS <= now.getTime()) {
      return { reason: "claim_window", dedupeKey: `job_unclaimed:window:${job.id}` };
    }
  }
  return null;
}

/**
 * Who made a task (the outer `jobs` row): its creator, or the author of the workflow that made
 * it. Columns of the outer query are named with their table: Drizzle leaves it out in a query on
 * one table.
 */
const taskMakerUserIdSql = sql<string | null>`coalesce("jobs"."created_by_user_id", (
  select vw.author_user_id from visual_workflows vw
  where vw.organization_id = "jobs"."organization_id"
    and vw.id::text = "jobs"."input_payload" -> 'metadata' ->> 'visualWorkflowId'
))`;

/**
 * Whether the task's workspace has a localization manager `listLocalizationManagerIds` would
 * find, for a query on `jobs`. Keep the two in step.
 */
const jobHasLocalizationManagerSql = sql<boolean>`exists (
  select 1 from organization_memberships lm
  where lm.organization_id = "jobs"."organization_id"
    and lm.role = 'localization_manager'
    and coalesce(lm.workos_membership_id, '') <> ''
    and not ${vendorTeamMemberSql(sql`lm.user_id`, sql`lm.organization_id`)}
)`;

/** The people among `userIds` who have not turned off notices about tasks they can claim. */
async function withAvailableTaskNotices(
  userIds: readonly string[],
  database: DatabaseClient,
): Promise<string[]> {
  if (userIds.length === 0) {
    return [];
  }
  const muted = await database
    .select({ userId: schema.userNotificationPreferences.userId })
    .from(schema.userNotificationPreferences)
    .where(
      and(
        inArray(schema.userNotificationPreferences.userId, [...userIds]),
        eq(schema.userNotificationPreferences.availableTasksEnabled, false),
      ),
    );
  const mutedIds = new Set(muted.map((row) => row.userId));
  return userIds.filter((userId) => !mutedIds.has(userId));
}

/** The workspace's active localization managers, not in a vendor team; the first 50. */
async function listLocalizationManagerIds(organizationId: string, database: DatabaseClient) {
  const rows = await database
    .select({ userId: schema.organizationMemberships.userId })
    .from(schema.organizationMemberships)
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, organizationId),
        eq(schema.organizationMemberships.role, "localization_manager"),
        sql`coalesce(${schema.organizationMemberships.workosMembershipId}, '') <> ''`,
        sql`not ${vendorTeamMemberSql(schema.organizationMemberships.userId, schema.organizationMemberships.organizationId)}`,
      ),
    )
    .limit(MAX_UNCLAIMED_MANAGER_RECIPIENTS);
  return rows.map((row) => row.userId);
}

/** Whether the person is still an active member of the workspace. */
async function isActiveMember(organizationId: string, userId: string, database: DatabaseClient) {
  const [membership] = await database
    .select({ userId: schema.organizationMemberships.userId })
    .from(schema.organizationMemberships)
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, organizationId),
        eq(schema.organizationMemberships.userId, userId),
        sql`coalesce(${schema.organizationMemberships.workosMembershipId}, '') <> ''`,
      ),
    )
    .limit(1);
  return membership !== undefined;
}

/** Tells the people who wait for a task that its owner is late with it. Once per due date. */
async function notifyTaskIsLate(
  job: JobNotificationSnapshot & { projectId: string },
  database: DatabaseClient,
): Promise<string[]> {
  const recipients = new Set<string>();
  if (!job.makerUserId) {
    for (const userId of await listLocalizationManagerIds(job.organizationId, database)) {
      recipients.add(userId);
    }
  } else if (await isActiveMember(job.organizationId, job.makerUserId, database)) {
    recipients.add(job.makerUserId);
  }
  return issueNotificationService.notifyJob({
    organizationId: job.organizationId,
    projectId: job.projectId,
    jobId: job.id,
    // The owner has their own reminder, so as the actor they are left out.
    actorUserId: job.ownerUserId,
    recipientUserIds: recipients,
    type: "job_late",
    dedupeKeyFor: () => `job_late:${job.id}:${job.dueAt?.getTime()}`,
    payload: jobPayload(job),
    deferEmail: true,
    database,
  });
}

/**
 * Tells a task's maker, while they are in the workspace, and the localization managers that
 * nobody has the task, so one of them gives it to someone. Once per person and `occurrence`.
 */
async function notifyTaskHasNobody(
  job: JobNotificationSnapshot & { projectId: string },
  occurrence: string,
  database: DatabaseClient,
): Promise<string[]> {
  const recipients = new Set(await listLocalizationManagerIds(job.organizationId, database));
  if (job.makerUserId && (await isActiveMember(job.organizationId, job.makerUserId, database))) {
    recipients.add(job.makerUserId);
  }
  return issueNotificationService.notifyJob({
    organizationId: job.organizationId,
    projectId: job.projectId,
    jobId: job.id,
    actorUserId: null,
    recipientUserIds: recipients,
    type: "job_unclaimed",
    dedupeKeyFor: (userId) => `job_unclaimed:nobody:${job.id}:${userId}:${occurrence}`,
    payload: jobPayload(job),
    deferEmail: true,
    database,
  });
}

/**
 * An `auto` task nobody could be given became a `claim` task (`autoAssignTask`): everyone
 * eligible (but `leaveOut`) hears it is available, and its maker and the localization managers
 * that nobody could be given it. Returns the new notification ids, whose email goes out with the
 * next digest.
 */
export async function notifyTaskNobodyCouldTake(input: {
  organizationId: string;
  jobId: string;
  leaveOut?: readonly string[];
  database?: DatabaseClient;
}): Promise<string[]> {
  const database = input.database ?? db;
  const [job] = await database
    .select({ ...jobSnapshotColumns, makerUserId: taskMakerUserIdSql })
    .from(schema.jobs)
    .where(
      and(eq(schema.jobs.id, input.jobId), eq(schema.jobs.organizationId, input.organizationId)),
    )
    .limit(1);
  if (!job?.projectId) {
    return [];
  }
  const occurrence = randomUUID();
  const leaveOut = new Set(input.leaveOut ?? []);
  const available = await withAvailableTaskNotices(
    (
      await listEligibleTaskOwnerIds({
        organizationId: job.organizationId,
        jobId: job.id,
        database,
      })
    ).filter((userId) => !leaveOut.has(userId)),
    database,
  );
  const ids: string[] = [];
  if (available.length > 0) {
    ids.push(
      ...(await issueNotificationService.notifyJob({
        organizationId: job.organizationId,
        projectId: job.projectId,
        jobId: job.id,
        actorUserId: null,
        recipientUserIds: available,
        type: "job_available",
        dedupeKeyFor: (userId) => `job_available:${job.id}:${userId}:${occurrence}`,
        payload: await newTaskPayload(job, database),
        deferEmail: true,
        database,
      })),
    );
  }
  ids.push(
    ...(await notifyTaskHasNobody({ ...job, projectId: job.projectId }, occurrence, database)),
  );
  return ids;
}

/**
 * Tells a task's creator (or the author of the workflow that made it) and the workspace's
 * localization managers when an open task with an audience is still unclaimed: after its
 * `claim_within_hours`, or when it is due within a day (`job_due_soon` needs an owner). Safe to
 * run often: each reason tells once.
 */
export async function runUnclaimedTaskSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
  /** How many tasks one run looks at; defaults to `DUE_SWEEP_LIMIT`. */
  limit?: number;
}): Promise<{ considered: number; notified: number }> {
  const now = input?.now ?? new Date();
  const database = input?.database ?? db;

  // When the task opened: its last move to waiting_for_review, or its creation if it was made open.
  // Every event records the job's status, so only creation and real status moves count: editing an
  // open task must not restart its claim window.
  const openedAtSql = sql`coalesce((
    select max(e.occurred_at) from job_change_events e
    where e.job_id = "jobs"."id"
      and e.to_status = 'waiting_for_review'
      and e.type in ('job.created', 'job.status_changed')
      and e.from_status is distinct from 'waiting_for_review'
  ), "jobs"."created_at")`;
  const openedAt = sql<Date | null>`${openedAtSql}`.mapWith((value: string | Date | null) =>
    value ? new Date(value) : null,
  );
  // Reminders already sent leave the sweep, so old tasks cannot fill it and starve newer ones.
  // The keys match `decideUnclaimedTaskReminder`; JavaScript due dates carry whole milliseconds.
  const reminderSent = (dedupeKey: ReturnType<typeof sql>) =>
    sql<boolean>`exists (
      select 1 from issue_notifications n
      where n.job_id = "jobs"."id" and n.type = 'job_unclaimed' and n.dedupe_key = ${dedupeKey}
    )`;
  const dueReminderSent = reminderSent(
    sql`'job_unclaimed:due:' || "jobs"."id" || ':' || floor(extract(epoch from "jobs"."due_at") * 1000)::bigint::text`,
  );
  const claimWindowReminderSent = reminderSent(sql`'job_unclaimed:window:' || "jobs"."id"`);
  const dueSoonPending = and(
    lte(schema.jobs.dueAt, new Date(now.getTime() + JOB_DUE_SOON_WINDOW_MS)),
    gte(schema.jobs.dueAt, new Date(now.getTime() - JOB_OVERDUE_LOOKBACK_MS)),
    sql`not ${dueReminderSent}`,
  );
  const claimWindowPending = and(
    isNotNull(schema.jobs.claimWithinHours),
    sql`${openedAtSql} + ${schema.jobs.claimWithinHours} * interval '1 hour' <= ${now.toISOString()}::timestamptz`,
    sql`not ${claimWindowReminderSent}`,
  );
  const jobs = await database
    .select({
      ...jobSnapshotColumns,
      claimWithinHours: schema.jobs.claimWithinHours,
      openedAt,
      dueReminderSent,
      claimWindowReminderSent,
      recipientUserId: taskMakerUserIdSql,
    })
    .from(schema.jobs)
    .where(
      and(
        sql`${schema.jobs.assignmentMode} = 'claim' and ${schema.jobs.ownerUserId} is null`,
        eq(schema.jobs.status, "waiting_for_review"),
        isNotNull(schema.jobs.projectId),
        or(dueSoonPending, claimWindowPending),
        // A task nobody can hear about writes no reminder, so it would never leave the sweep and
        // would starve newer tasks. It comes back once it has a maker or the workspace a manager.
        or(sql`${taskMakerUserIdSql} is not null`, jobHasLocalizationManagerSql),
      ),
    )
    .orderBy(schema.jobs.createdAt)
    .limit(input?.limit ?? DUE_SWEEP_LIMIT);

  const managersByOrganization = new Map<string, string[]>();
  async function localizationManagers(organizationId: string) {
    const cached = managersByOrganization.get(organizationId);
    if (cached) return cached;
    const ids = await listLocalizationManagerIds(organizationId, database);
    managersByOrganization.set(organizationId, ids);
    return ids;
  }

  const notificationIds: string[] = [];
  for (const job of jobs) {
    const reminder = decideUnclaimedTaskReminder(job, now);
    if (!reminder) continue;
    const recipients = [
      ...new Set([
        ...(job.recipientUserId ? [job.recipientUserId] : []),
        ...(await localizationManagers(job.organizationId)),
      ]),
    ];
    if (recipients.length === 0) continue;
    try {
      const [stillUnclaimed] = await database
        .select({ id: schema.jobs.id })
        .from(schema.jobs)
        .where(and(eq(schema.jobs.id, job.id), unclaimedTaskWhere(job)))
        .limit(1);
      if (!stillUnclaimed) continue;
      const ids = await issueNotificationService.notifyJob({
        organizationId: job.organizationId,
        projectId: job.projectId!,
        jobId: job.id,
        actorUserId: null,
        recipientUserIds: recipients,
        type: "job_unclaimed",
        dedupeKeyFor: () => reminder.dedupeKey,
        payload: jobPayload(job),
        deferEmail: true,
        database,
      });
      notificationIds.push(...ids);
    } catch (error) {
      logger.warn(
        { jobId: job.id, error: error instanceof Error ? error.name : "unknown" },
        "unclaimed task reminder failed",
      );
    }
  }

  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { considered: jobs.length, notified: notificationIds.length };
}
