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
import {
  sortRowsBy,
  type TableSort,
  type TableSortValue,
} from "@/components/ui/table-column-layout";

import { isClosedJobStatus, type JobStatus } from "./job-status";
import type { TrackedJob } from "./tracked-job";

/** The columns of a list of jobs that sort it. The service sorts by the same ones. */
export const JOB_SORT_COLUMNS = ["name", "status", "project", "due", "updated"] as const;

export type JobSortColumn = (typeof JOB_SORT_COLUMNS)[number];

export function isJobSortColumn(columnId: string | undefined): columnId is JobSortColumn {
  return (JOB_SORT_COLUMNS as readonly (string | undefined)[]).includes(columnId);
}

/** The list's own order. */
export const NEWEST_JOBS_FIRST = { columnId: "updated", descending: true } as const;

/** What needs work first, in the same order as go-svc's project-job-sort.go. */
const STATUS_ORDER: readonly string[] = [
  "waiting_for_review",
  "failed",
  "queued",
  "running",
  "succeeded",
  "cancelled",
] satisfies JobStatus[];

function timeOf(value: string | null) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? null : time;
}

const SORT_VALUES: Record<JobSortColumn, (job: TrackedJob) => TableSortValue> = {
  name: (job) => job.name,
  status: (job) => {
    const place = STATUS_ORDER.indexOf(job.status);
    return place === -1 ? null : place;
  },
  project: (job) => job.projectName,
  due: (job) => timeOf(job.dueDate),
  updated: (job) => timeOf(job.updatedAt),
};

/**
 * Jobs in the order of a column. The service already picked which jobs come first when there are
 * more than one list holds. This puts them in the order of the reader's language, and sorts the jobs
 * of a TMS, which come all at once. A sort by one of the workspace's own fields is left as it came.
 */
export function sortJobs(
  jobs: readonly TrackedJob[],
  sort: TableSort | null,
  locale?: string,
): readonly TrackedJob[] {
  const { columnId, descending } = sort ?? NEWEST_JOBS_FIRST;
  if (!isJobSortColumn(columnId)) return jobs;
  const newestFirst = sortRowsBy(jobs, SORT_VALUES.updated, true);
  const sorted = sortRowsBy(newestFirst, SORT_VALUES[columnId], descending, locale);
  if (columnId !== "due") return sorted;
  // Nobody waits for a finished job, so its date never pushes open work down.
  return sortRowsBy(sorted, (job) => Number(isClosedJobStatus(job.status)), false);
}
