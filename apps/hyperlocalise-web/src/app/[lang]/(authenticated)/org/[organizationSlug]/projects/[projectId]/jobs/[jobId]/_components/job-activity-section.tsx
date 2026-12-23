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
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useRef, type ComponentProps } from "react";

import { useAssignableIssueMembersQuery } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/use-assignable-issue-members";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { buildJobDetailHref } from "../../../../../jobs/_components/jobs-view-helpers";
import {
  buildJobActivity,
  hasTerminalJobEvent,
  latestWorkItem,
  shouldPollJobEvents,
  isJobStatusActive,
} from "./build-job-activity";
import { JobFailureNotice } from "./job-failure-notice";
import { JobActivityView } from "./job-activity-view";
import { isProviderBackedJob, type JobDetailRecord } from "./job-detail-types";
import { isNativeFileTranslationJob } from "./native-job-detail-helpers";

export const JOB_ACTIVITY_POLL_INTERVAL_MS = 3000;

export function hasJobActivityFeed(job: JobDetailRecord) {
  // Tasks made of strings record the same events as file jobs.
  return (
    isNativeFileTranslationJob(job) ||
    (!isProviderBackedJob(job) &&
      job.type === "keys" &&
      (job.kind === "translation" || job.kind === "proofread"))
  );
}

type ActivityJob = Pick<
  JobDetailRecord,
  | "id"
  | "status"
  | "workflowRunId"
  | "createdAt"
  | "createdByUserId"
  | "inputPayload"
  | "dueAt"
  | "ownerUserId"
  | "ownerTeamId"
>;

/** The fields whose edits Activity lists, so a saved change refetches it. */
function jobDetailsKey(job: ActivityJob) {
  const payload = job.inputPayload as { metadata?: unknown } | null | undefined;
  return JSON.stringify([payload?.metadata ?? null, job.dueAt, job.ownerUserId, job.ownerTeamId]);
}

export function JobActivitySection({
  organizationSlug,
  projectId,
  job,
  failureNotice,
}: {
  failureNotice?: ComponentProps<typeof JobFailureNotice> | null;
  organizationSlug: string;
  projectId: string;
  job: ActivityJob;
}) {
  const { client: goSvcClient } = useGoSvcClient();
  const terminalEventWaitStartedAt = useRef<number | null>(null);

  const eventsQuery = useQuery({
    // A saved title, description, due date or assignee adds a row, so those refetch it too.
    queryKey: [
      "job-events",
      organizationSlug,
      job.id,
      job.status,
      job.workflowRunId,
      jobDetailsKey(job),
    ],
    queryFn: () => goSvcClient.job.listEvents(organizationSlug, job.id, { includeDetails: true }),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => {
      const events = query.state.data?.events;
      const waitingForTerminalEventMs = terminalEventWaitStartedAt.current
        ? Date.now() - terminalEventWaitStartedAt.current
        : 0;
      return shouldPollJobEvents(job.status, events, {
        waitingForTerminalEventMs,
        workflowRunId: job.workflowRunId,
      })
        ? JOB_ACTIVITY_POLL_INTERVAL_MS
        : false;
    },
  });

  const events = eventsQuery.data?.events;
  if (
    (job.status === "succeeded" || job.status === "failed") &&
    !hasTerminalJobEvent(events, job.workflowRunId)
  ) {
    terminalEventWaitStartedAt.current ??= Date.now();
  } else {
    terminalEventWaitStartedAt.current = null;
  }
  const membersQuery = useAssignableIssueMembersQuery({ organizationSlug, projectId });

  const items = useMemo(
    () => (events ? buildJobActivity(events, { jobStatus: job.status }) : null),
    [events, job.status],
  );
  const memberNames = useMemo(
    () => new Map((membersQuery.data?.members ?? []).map((m) => [m.userId, m.displayName])),
    [membersQuery.data],
  );
  const resolveActorName = (userId: string | null) =>
    userId ? (memberNames.get(userId) ?? null) : null;

  const latest = items ? latestWorkItem(items) : undefined;
  const failedRun =
    !eventsQuery.isPlaceholderData &&
    latest?.kind === "run" &&
    latest.stage === "failed" &&
    (!job.workflowRunId || job.workflowRunId === latest.id)
      ? latest
      : undefined;
  return (
    <>
      {failureNotice && <JobFailureNotice {...failureNotice} run={failedRun} />}
      <JobActivityView
        items={items}
        createdAt={job.createdAt}
        createdByName={resolveActorName(job.createdByUserId)}
        resolveActorName={resolveActorName}
        buildJobHref={(jobId) => buildJobDetailHref(organizationSlug, projectId, jobId)}
        // While a run is going, a failed refresh also means its progress is no longer live.
        loadFailed={eventsQuery.isError && (!events || isJobStatusActive(job.status))}
        now={eventsQuery.dataUpdatedAt || Date.now()}
      />
    </>
  );
}
