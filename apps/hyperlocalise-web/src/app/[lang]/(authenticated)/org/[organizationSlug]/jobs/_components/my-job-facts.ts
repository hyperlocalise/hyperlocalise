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
import { getJobInputPayloadString } from "@/lib/projects/jobs/native-job-source-file-display";
import { isWaitingTask, taskStepOfJob } from "@/lib/projects/jobs/person-task";
import type { SortableJob } from "@/packages/jobs/tracking-jobs/my-jobs-sections";

import { getJobName, getJobTargetLocaleIds, type JobRow } from "./job-row";
import { jobDueDate } from "./jobs-view-helpers";

const DEFAULT_FILE_TITLE_TIMESTAMP = / · \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** Drops the creation time from a default file job title; the row shows its own time. */
export function stripDefaultTitleTimestamp(title: string) {
  return title.replace(DEFAULT_FILE_TITLE_TIMESTAMP, "");
}

/**
 * The same for the jobs of one source file that can share a row. Tasks handed to different people
 * stay apart even when they share a file, and so do the steps of one chain: a row has one title.
 */
function requestKey(job: JobRow) {
  if (job.externalProviderKind) return null;
  const sourceFileId = getJobInputPayloadString(job.inputPayload, "sourceFileId");
  if (!sourceFileId) return null;
  return [
    job.projectId ?? "workspace",
    job.kind,
    taskStepOfJob(job) ?? "",
    job.ownerUserId ?? "",
    sourceFileId,
    stripDefaultTitleTimestamp(getJobName(job)),
  ].join("|");
}

/** What My jobs sorts and folds a job by. */
export function myJobFacts(
  job: JobRow,
): Pick<SortableJob, "dueDate" | "locales" | "isWaiting" | "requestKey"> {
  return {
    dueDate: jobDueDate(job),
    locales: getJobTargetLocaleIds(job),
    isWaiting: isWaitingTask(job),
    requestKey: requestKey(job),
  };
}
