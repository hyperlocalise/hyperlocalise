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
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef } from "react";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import {
  buildJobActivity,
  hasTerminalJobEvent,
  isJobStatusActive,
  shouldPollJobEvents,
  type JobActivityItem,
} from "./build-job-activity";
import type { JobDetailRecord } from "./job-detail-types";

export const JOB_ACTIVITY_POLL_INTERVAL_MS = 3000;

export type ActivityJob = Pick<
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

export type JobActivity = {
  /** `null` while the first load is in flight. */
  items: JobActivityItem[] | null;
  /** The job changed and its new events are still loading, so these are the ones from before. */
  isPrevious: boolean;
  /** Nothing loaded, or a run is going and the last refresh failed, so it is no longer live. */
  loadFailed: boolean;
  /** When the events were last read. */
  now: number;
};

/**
 * What happened on a job, refreshed while its agent works. The page reads it once, for both the
 * Activity feed and the status panel. Pass `null` when the job has no feed.
 */
export function useJobActivity({
  organizationSlug,
  job,
}: {
  organizationSlug: string;
  job: ActivityJob | null;
}): JobActivity {
  const { client: goSvcClient } = useGoSvcClient();
  const terminalEventWait = useRef<{ jobId: string; startedAt: number } | null>(null);

  const eventsQuery = useQuery({
    // A saved title, description, due date or assignee adds a row, so those refetch it too.
    queryKey: [
      "job-events",
      organizationSlug,
      job?.id,
      job?.status,
      job?.workflowRunId,
      job ? jobDetailsKey(job) : null,
    ],
    queryFn: () => goSvcClient.job.listEvents(organizationSlug, job!.id, { includeDetails: true }),
    enabled: job !== null,
    // Never another job's events.
    placeholderData: (previous, previousQuery) =>
      job && previousQuery?.queryKey[2] === job.id ? previous : undefined,
    refetchInterval: (query) => {
      if (!job) return false;
      const waitingForTerminalEventMs = terminalEventWait.current
        ? Date.now() - terminalEventWait.current.startedAt
        : 0;
      return shouldPollJobEvents(job.status, query.state.data?.events, {
        waitingForTerminalEventMs,
        workflowRunId: job.workflowRunId,
      })
        ? JOB_ACTIVITY_POLL_INTERVAL_MS
        : false;
    },
  });

  const events = eventsQuery.data?.events;
  if (
    job &&
    (job.status === "succeeded" || job.status === "failed") &&
    !hasTerminalJobEvent(events, job.workflowRunId)
  ) {
    if (terminalEventWait.current?.jobId !== job.id) {
      terminalEventWait.current = { jobId: job.id, startedAt: Date.now() };
    }
  } else {
    terminalEventWait.current = null;
  }

  const jobStatus = job?.status;
  const items = useMemo(
    () => (events && jobStatus ? buildJobActivity(events, { jobStatus }) : null),
    [events, jobStatus],
  );

  return {
    items,
    isPrevious: eventsQuery.isPlaceholderData,
    loadFailed:
      eventsQuery.isError && (!events || (jobStatus !== undefined && isJobStatusActive(jobStatus))),
    now: eventsQuery.dataUpdatedAt || Date.now(),
  };
}
