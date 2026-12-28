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
import { useMemo } from "react";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { TrackedJob } from "@/packages/jobs/tracking-jobs/tracked-job";

import type { JobRow } from "./job-row";

/** What a list shows for a job's words, progress and open comments. */
export type JobNumbersOf = (jobId: string) => TrackedJob["numbers"];

/**
 * The words, progress and open comments of the listed jobs. They are read after the jobs, so the
 * list never waits for them.
 */
export function useJobNumbers(
  organizationSlug: string,
  jobs: readonly JobRow[],
  { enabled }: { enabled: boolean },
): JobNumbersOf {
  const { client } = useGoSvcClient();
  // In one order, so that sorting the list does not read them again.
  const jobIds = jobs.map(({ id }) => id).sort();
  const { data, isPlaceholderData, isError } = useQuery({
    // Under "jobs", so that a change to a job reads them again.
    queryKey: ["jobs", organizationSlug, "numbers", jobIds],
    queryFn: async () => (await client.job.numbers(organizationSlug, jobIds)).numbers,
    enabled: enabled && jobIds.length > 0,
    placeholderData: keepPreviousData,
  });
  return useMemo(() => {
    const known = new Map(data?.map((numbers) => [numbers.jobId, numbers]));
    // The service leaves out a job it has no numbers for.
    const missing = data && !isPlaceholderData ? null : isError ? "failed" : "loading";
    return (jobId) => known.get(jobId) ?? missing;
  }, [data, isPlaceholderData, isError]);
}
