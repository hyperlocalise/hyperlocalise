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
import { isClosedJobStatus, type JobStatus } from "./job-status";

const OPEN_JOB_STATUSES = new Set<string>(["queued", "running", "waiting_for_review"]);

type MarkedJob = { status: string; urgent?: boolean; urgentFileCount?: number };

type RecentJob = { updatedAt: string; completedAt: string | null };

type DatedJob = RecentJob & { dueDate: string | null };

/** Whether an unfinished job, or a file in it, is marked as urgent. */
export function isUrgentJob(job: MarkedJob) {
  return OPEN_JOB_STATUSES.has(job.status) && Boolean(job.urgent || job.urgentFileCount);
}

export function compareUrgentFirst(a: MarkedJob, b: MarkedJob) {
  return Number(isUrgentJob(b)) - Number(isUrgentJob(a));
}

function toTimestamp(value: string | null) {
  if (!value) return null;
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

export function compareRecentFirst(a: RecentJob, b: RecentJob) {
  const aTime = toTimestamp(a.completedAt) ?? toTimestamp(a.updatedAt) ?? 0;
  const bTime = toTimestamp(b.completedAt) ?? toTimestamp(b.updatedAt) ?? 0;
  return bTime - aTime;
}

export function compareDueSoonestFirst(a: DatedJob, b: DatedJob) {
  const aDue = toTimestamp(a.dueDate);
  const bDue = toTimestamp(b.dueDate);
  if (aDue !== null && bDue !== null && aDue !== bDue) return aDue - bDue;
  if (aDue !== null && bDue === null) return -1;
  if (aDue === null && bDue !== null) return 1;
  return compareRecentFirst(a, b);
}

/** Open work is ordered by due date, urgent work first; closed and failed work by most recent activity. */
export function sortBoardJobs<T extends DatedJob & MarkedJob>(status: JobStatus, jobs: T[]): T[] {
  const byRecency = isClosedJobStatus(status) || status === "failed";
  return jobs.toSorted(
    byRecency
      ? compareRecentFirst
      : (a, b) => compareUrgentFirst(a, b) || compareDueSoonestFirst(a, b),
  );
}
