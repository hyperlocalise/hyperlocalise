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
import { and, eq, gte, inArray, isNotNull, isNull, lte, or } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type { IssueNotificationPayload } from "@/lib/database/schema/issue-sheet";
import type { JobChangeEventRecord } from "@/lib/job-change-events/job-change-events-contract";
import { createLogger } from "@/lib/log";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";
import { issueNotificationService } from "@/lib/projects/issue-sheet/issue-notification-service";

import { readJobTargetLocales } from "./job-target-locales";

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
  inputPayload: unknown;
};

export type JobNotificationDecision = {
  type: "job_assigned" | "job_ready_for_review";
  recipientUserId: string;
  actorUserId: string | null;
  dedupeKey: string;
};

function isOpenStatus(status: string): boolean {
  return (OPEN_JOB_STATUSES as readonly string[]).includes(status);
}

/**
 * Who a job change should tell, if anyone. Assignment tells the new owner unless they created
 * the job for themselves. A job reaching review tells its owner. Agent jobs, finished jobs and
 * workspace-level jobs tell nobody. The event id is in the dedupe key, so a replayed event is a
 * no-op while assigning someone again later notifies them again.
 */
export function decideJobChangeNotification(
  event: Pick<JobChangeEventRecord, "id" | "type" | "fromStatus" | "toStatus" | "actorUserId">,
  job: JobNotificationSnapshot,
): JobNotificationDecision | null {
  if (!job.projectId || !job.ownerUserId || !isOpenStatus(job.status)) {
    return null;
  }

  if (event.type === "job.created" || event.type === "job.assignee_changed") {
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
    return {
      type: "job_ready_for_review",
      recipientUserId: job.ownerUserId,
      actorUserId: null,
      dedupeKey: `job_ready_for_review:${job.id}:${event.id}`,
    };
  }

  return null;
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
  inputPayload: schema.jobs.inputPayload,
};

/** Events that can never tell anyone, decided from the event alone so the job is not read. */
export function isJobChangeEventSilent(
  event: Pick<JobChangeEventRecord, "type" | "toStatus" | "assigneeType">,
): boolean {
  switch (event.type) {
    case "job.created":
    case "job.assignee_changed":
      return event.assigneeType === "agent";
    case "job.status_changed":
      return event.toStatus !== "waiting_for_review";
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
    .select(jobSnapshotColumns)
    .from(schema.jobs)
    .where(
      and(eq(schema.jobs.id, event.jobId), eq(schema.jobs.organizationId, event.organizationId)),
    )
    .limit(1);
  if (!job) {
    return [];
  }

  const decision = decideJobChangeNotification(event, job);
  if (!decision) {
    return [];
  }

  return issueNotificationService.notifyJob({
    organizationId: job.organizationId,
    projectId: job.projectId!,
    jobId: job.id,
    actorUserId: decision.actorUserId,
    recipientUserIds: [decision.recipientUserId],
    type: decision.type,
    dedupeKeyFor: () => decision.dedupeKey,
    payload: jobPayload(job),
    deferEmail: true,
    database,
  });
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
 * Reminds owners of open tasks that are due within a day or are overdue. Safe to run often:
 * each due date reminds once per kind, and a new due date reminds again.
 */
export async function runJobDueReminderSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
}): Promise<{ considered: number; notified: number }> {
  const now = input?.now ?? new Date();
  const database = input?.database ?? db;

  const jobs = await database
    .select(jobSnapshotColumns)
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
