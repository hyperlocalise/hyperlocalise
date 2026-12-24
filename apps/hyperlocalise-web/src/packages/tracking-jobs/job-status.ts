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
import type { ComponentType } from "react";
import { DotsThreeCircleIcon, type IconProps } from "@phosphor-icons/react";

import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { STATUS_STYLES, type StatusKind } from "@/components/ui/status-badge";

/** Every job status, in the order that the board shows them. */
export const JOB_STATUSES = [
  "queued",
  "running",
  "waiting_for_review",
  "failed",
  "succeeded",
  "cancelled",
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

/** The statuses that a list can be narrowed to, in the order that its filter shows them. */
export const JOB_STATUS_FILTERS = [
  "queued",
  "running",
  "succeeded",
  "failed",
  "waiting_for_review",
  "cancelled",
] as const satisfies readonly JobStatus[];

export type JobStatusFilter = "all" | JobStatus;

/** A status, or "other" for one this app doesn't know. */
export type JobStatusKey = JobStatus | "other";

export function isJobStatus(status: string): status is JobStatus {
  return (JOB_STATUSES as readonly string[]).includes(status);
}

const CLOSED_JOB_STATUSES = new Set<string>(["succeeded", "cancelled"]);

/** Whether a job is finished or cancelled. A failed job still needs someone. */
export function isClosedJobStatus(status: string) {
  return CLOSED_JOB_STATUSES.has(status);
}

/** What each job status means, for `StatusBadge` and `StatusMark`. */
export const JOB_STATUS_KINDS = {
  queued: "queued",
  running: "running",
  waiting_for_review: "waiting",
  failed: "failed",
  succeeded: "done",
  cancelled: "stopped",
} as const satisfies Record<JobStatus, StatusKind>;

type JobStatusStyle = {
  icon: ComponentType<IconProps>;
  iconClassName: string;
  countIntent: SemanticIntent;
};

function jobStatusStyle(status: JobStatus): JobStatusStyle {
  const { icon, iconClassName, intent } = STATUS_STYLES[JOB_STATUS_KINDS[status]];
  return { icon, iconClassName, countIntent: intent };
}

/** Every status has its own icon, so color is never the only cue. */
export const JOB_STATUS_STYLES: Record<JobStatusKey, JobStatusStyle> = {
  queued: jobStatusStyle("queued"),
  running: jobStatusStyle("running"),
  waiting_for_review: jobStatusStyle("waiting_for_review"),
  failed: jobStatusStyle("failed"),
  succeeded: jobStatusStyle("succeeded"),
  cancelled: jobStatusStyle("cancelled"),
  other: {
    icon: DotsThreeCircleIcon,
    iconClassName: "text-subtle-foreground",
    countIntent: "neutral",
  },
};
