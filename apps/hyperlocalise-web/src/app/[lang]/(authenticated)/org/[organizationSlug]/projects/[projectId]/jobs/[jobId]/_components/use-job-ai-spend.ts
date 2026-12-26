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
import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client-instance";
import { isClosedJobStatus } from "@/packages/jobs/tracking-jobs/job-status";

/** Charges are priced a moment after the work ends. */
const RECHECK_MS = 5_000;
const MAX_CHECKS = 12;

/** What an AI job used of the AI credit. Null when it used none, or for people who can't see it. */
export function useJobAiSpend({
  organizationSlug,
  projectId,
  jobId,
  status,
  enabled,
}: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  /** Undefined while the job loads. */
  status: string | undefined;
  enabled: boolean;
}) {
  const closed = status !== undefined && isClosedJobStatus(status);
  const { data } = useQuery({
    queryKey: ["job-ai-spend", organizationSlug, projectId, jobId, status],
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
        "job-ai-spend"
      ][":jobId"].$get({ param: { organizationSlug, projectId, jobId } });
      if (response.status !== 200) throw new Error("job_ai_spend_failed");
      return (await response.json()).spend;
    },
    enabled: enabled && status !== undefined,
    refetchInterval: ({ state }) =>
      closed && state.data && !state.data.settled && state.dataUpdateCount < MAX_CHECKS
        ? RECHECK_MS
        : false,
  });
  return data ? { ...data, finished: closed && data.settled } : null;
}
