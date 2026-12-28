"use client";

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
import { useMemo, type ComponentProps } from "react";

import { useAssignableIssueMembersQuery } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/use-assignable-issue-members";

import {
  isJobStatusActive,
  latestWorkItem,
  type JobActivity,
} from "@/packages/jobs/following-jobs/job-activity";
import { JobFailureNotice } from "@/packages/jobs/following-jobs/job-failure-notice";
import { JobActivityView } from "@/packages/jobs/following-jobs/job-activity-view";
import { isProviderBackedJob, type JobDetailRecord } from "./job-detail-types";
import { isNativeFileTranslationJob } from "./native-job-detail-helpers";
import type { ActivityJob } from "./use-job-activity";
import { useUndoJob } from "./use-undo-job";
import { workspaceJobLink } from "./workspace-job-link";

export function hasJobActivityFeed(job: JobDetailRecord) {
  // Tasks made of strings record the same events as file jobs.
  return (
    isNativeFileTranslationJob(job) ||
    (!isProviderBackedJob(job) &&
      job.type === "keys" &&
      (job.kind === "translation" || job.kind === "proofread"))
  );
}

export function JobActivitySection({
  organizationSlug,
  projectId,
  job,
  activity,
  failureNotice,
  canUndo = false,
  undoLarge,
}: {
  failureNotice?: ComponentProps<typeof JobFailureNotice> | null;
  organizationSlug: string;
  projectId: string;
  job: ActivityJob;
  activity: JobActivity;
  /** For managers, who may put back what the job wrote. */
  canUndo?: boolean;
  undoLarge?: Parameters<typeof useUndoJob>[0]["undoLarge"];
}) {
  const membersQuery = useAssignableIssueMembersQuery({ organizationSlug, projectId });

  const memberNames = useMemo(
    () => new Map((membersQuery.data?.members ?? []).map((m) => [m.userId, m.displayName])),
    [membersQuery.data],
  );
  const resolveActorName = (userId: string | null) =>
    userId ? (memberNames.get(userId) ?? null) : null;

  const { items } = activity;
  const undo = useUndoJob({
    organizationSlug,
    projectId,
    jobId: job.id,
    enabled: canUndo && !isJobStatusActive(job.status),
    undoLarge,
  });
  const latest = items ? latestWorkItem(items) : undefined;
  const failedRun =
    !activity.isPrevious &&
    latest?.kind === "run" &&
    latest.stage === "failed" &&
    (!job.workflowRunId || job.workflowRunId === latest.id)
      ? latest
      : undefined;
  return (
    <>
      {failureNotice && (
        // While the run loads, its details are left out too, so the notice doesn't shrink later.
        <JobFailureNotice
          {...failureNotice}
          showDetails={(items !== null || activity.loadFailed) && !failedRun}
        />
      )}
      <JobActivityView
        items={items}
        explainedRunId={failureNotice && failedRun ? failedRun.id : null}
        createdAt={job.createdAt}
        createdByName={resolveActorName(job.createdByUserId)}
        createdByUserId={job.createdByUserId}
        names={activity.names}
        resolveActorName={resolveActorName}
        renderJobLink={workspaceJobLink(organizationSlug, projectId)}
        loadFailed={activity.loadFailed}
        undo={undo}
        now={activity.now}
      />
    </>
  );
}
