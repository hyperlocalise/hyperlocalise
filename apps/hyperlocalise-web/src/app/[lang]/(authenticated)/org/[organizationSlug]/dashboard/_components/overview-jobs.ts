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
import type { IntlShape } from "react-intl";

import {
  resolveDefaultJobContentEditorQueueFilter,
  type JobContentEditorTarget,
} from "@/lib/projects/job-content-editor-routing";
import { isWaitingTask } from "@/lib/projects/jobs/person-task";
import { getDueUrgency } from "@/lib/time-zone/due-urgency";
import { isClosedJobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import { isStaleJob } from "@/packages/jobs/tracking-jobs/my-jobs-sections";
import type {
  OverviewOpenWork,
  OverviewRisk,
  OverviewRiskGroup,
  OverviewRiskKind,
  OverviewWorkload,
} from "@/packages/workspace/viewing-overview/overview";
import {
  compareRisks,
  earliest,
  type OverviewAssignment,
  type OverviewAssignmentAction,
} from "@/packages/workspace/viewing-overview/overview-mode";

import { getJobName, getJobTargetLocaleIds, type JobRow } from "../../jobs/_components/job-row";
import {
  buildJobContentEditorHref,
  buildJobDetailHref,
  compareJobsDueSoonestFirst,
  jobDueDate,
} from "../../jobs/_components/jobs-view-helpers";
import { stripDefaultTitleTimestamp } from "../../jobs/_components/my-job-facts";

// --- Work of connected projects, read live from the provider ---

function isOpenJob(job: Pick<JobRow, "status">) {
  return !isClosedJobStatus(job.status) && job.status !== "failed";
}

export function openWorkFromJobs(jobs: readonly JobRow[], now: number): OverviewOpenWork {
  const open = jobs.filter(isOpenJob);
  return {
    openJobCount: open.length,
    projectIds: [...new Set(open.flatMap((job) => (job.projectId ? [job.projectId] : [])))],
    nextDueAt: earliest(
      open.map(jobDueDate).filter((due) => due !== null && Date.parse(due) >= now),
    ),
  };
}

function riskKindOfJob(job: JobRow, now: number): OverviewRiskKind | null {
  if (job.status === "failed") return "job_failed";
  if (!isOpenJob(job)) return null;
  const urgency = getDueUrgency(jobDueDate(job), now);
  if (urgency === "overdue") return "overdue";
  return urgency === "soon" ? "due_soon" : null;
}

export function risksFromJobs(
  organizationSlug: string,
  jobs: readonly JobRow[],
  now: number,
): OverviewRiskGroup {
  const risks = jobs.flatMap((job): OverviewRisk[] => {
    const kind = riskKindOfJob(job, now);
    if (!kind) return [];
    return [
      {
        id: job.id,
        source: "job",
        kind,
        title: job.externalTitle?.trim()
          ? { kind: "text", text: job.externalTitle.trim() }
          : { kind: "id", id: job.id },
        projectId: job.projectId,
        projectName: job.projectName,
        jobKind: job.kind,
        status: job.status,
        targetLocales:
          job.externalTargetLocales ?? (job.reviewTargetLocale ? [job.reviewTargetLocale] : []),
        owners: job.externalAssignedUsers ?? [],
        assignedToAgent: false,
        dueAt: jobDueDate(job),
        href: buildJobDetailHref(organizationSlug, job.projectId, job.id),
      },
    ];
  });
  return { total: risks.length, items: risks.toSorted(compareRisks) };
}

// --- The person's own assignments ---

/** Open assignments that are still live, soonest due first; tasks that cannot start yet go last. */
export function selectOverviewAssignments(jobs: readonly JobRow[], now: number): JobRow[] {
  return jobs
    .filter(
      (job) =>
        !isClosedJobStatus(job.status) &&
        !job.failureSettled &&
        !isStaleJob({ ...job, dueDate: jobDueDate(job) }, now),
    )
    .toSorted(
      (a, b) =>
        Number(isWaitingTask(a)) - Number(isWaitingTask(b)) || compareJobsDueSoonestFirst(a, b),
    );
}

/** The button of an assignment. It opens the task's own strings whenever there is an editor. */
export function overviewAssignmentAction(
  organizationSlug: string,
  job: JobRow & Pick<JobContentEditorTarget, "afterJobId">,
  workload: OverviewWorkload | undefined,
): OverviewAssignmentAction {
  const detailHref = buildJobDetailHref(organizationSlug, job.projectId, job.id);
  if (job.status === "failed") return { kind: "error", href: detailHref };
  const editorHref = buildJobContentEditorHref(organizationSlug, job.projectId, job);
  if (!editorHref) return { kind: "view", href: detailHref };
  switch (resolveDefaultJobContentEditorQueueFilter(job)) {
    case "needs_review":
      return { kind: "review", href: editorHref };
    case "untranslated": {
      const started =
        job.status === "running" ||
        (workload !== undefined &&
          workload.untranslatedStrings > 0 &&
          workload.awaitingReviewStrings > 0);
      return { kind: started ? "continue" : "translate", href: editorHref };
    }
    default:
      return { kind: "view", href: editorHref };
  }
}

/** A job as the overview shows it. */
export function toOverviewAssignment(
  organizationSlug: string,
  job: JobRow,
  workload: OverviewWorkload | undefined,
  intl: IntlShape,
): OverviewAssignment {
  return {
    id: job.id,
    title: stripDefaultTitleTimestamp(getJobName(job, intl)),
    projectId: job.projectId,
    projectName: job.projectName,
    targetLocales: getJobTargetLocaleIds(job),
    dueAt: jobDueDate(job),
    action: overviewAssignmentAction(organizationSlug, job, workload),
    workload,
  };
}
