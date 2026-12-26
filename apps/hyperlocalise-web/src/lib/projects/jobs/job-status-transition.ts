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
import type { JobStatus } from "@/lib/job-change-events/job-change-events-contract";

/**
 * User-requested lifecycle transitions. Terminal jobs stay immutable; retry creates or queues a
 * new attempt through its dedicated service instead of reopening completed work in place.
 */
export const JOB_STATUS_TRANSITIONS = {
  queued: ["running", "waiting_for_review", "failed", "cancelled"],
  running: ["waiting_for_review", "succeeded", "failed", "cancelled"],
  waiting_for_review: ["succeeded", "failed", "cancelled"],
  succeeded: [],
  failed: [],
  cancelled: [],
} as const satisfies Record<JobStatus, readonly JobStatus[]>;

export type JobTransitionErrorCode =
  | "job_not_found"
  | "permission_denied"
  | "invalid_transition"
  | "version_conflict"
  | "status_conflict"
  | "unknown_outcome";

export function canTransitionJobStatus(from: JobStatus, to: JobStatus): boolean {
  return (JOB_STATUS_TRANSITIONS[from] as readonly JobStatus[]).includes(to);
}

export function isTerminalJobStatus(status: JobStatus): boolean {
  return JOB_STATUS_TRANSITIONS[status].length === 0;
}
