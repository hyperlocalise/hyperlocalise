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
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import {
  fetchNativeProjectJobs,
  fetchTmsProjectJobs,
  selectRecentProjectJobs,
} from "@/lib/projects/jobs/fetch-project-jobs";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import type { ApiJob } from "../../../jobs/_components/jobs-page-view";

/** Recent activity shows the newest of these. */
export const PROJECT_OVERVIEW_JOBS_FETCH_LIMIT = 50;
/**
 * Open and failed jobs the focus panel and language rows read, whatever their age. go-svc refuses
 * a list of more than 100 jobs.
 */
export const PROJECT_OVERVIEW_OPEN_JOBS_LIMIT = 100;

export function useProjectOverviewJobsQuery(
  organizationSlug: string,
  projectId: string,
  options?: { enabled?: boolean },
) {
  const { client: goSvcClient } = useGoSvcClient();
  const parsedProviderProject = parseProviderProjectId(projectId);

  return useQuery({
    queryKey: [
      "project-overview-jobs",
      organizationSlug,
      projectId,
      parsedProviderProject?.providerKind ?? "native",
    ],
    enabled: options?.enabled ?? true,
    queryFn: async () => {
      if (parsedProviderProject) {
        const jobs = await fetchTmsProjectJobs(
          organizationSlug,
          parsedProviderProject.externalProjectId,
          { recent: true },
        );
        return selectRecentProjectJobs(jobs, PROJECT_OVERVIEW_JOBS_FETCH_LIMIT) as ApiJob[];
      }

      return (await fetchNativeProjectJobs(goSvcClient.job, organizationSlug, projectId, {
        limit: PROJECT_OVERVIEW_JOBS_FETCH_LIMIT,
      })) as ApiJob[];
    },
  });
}

/**
 * Queued, running, in-review and failed jobs of a native project. Unlike the recent list, an
 * old open job stays here however many other jobs were updated after it. TMS projects have no
 * open filter, so this returns null for them and callers use the recent list.
 */
export function useProjectOverviewOpenJobsQuery(
  organizationSlug: string,
  projectId: string,
  options?: { enabled?: boolean },
) {
  const { client: goSvcClient } = useGoSvcClient();
  const isTms = parseProviderProjectId(projectId) !== null;

  return useQuery({
    queryKey: ["project-overview-jobs", organizationSlug, projectId, "open"],
    enabled: (options?.enabled ?? true) && !isTms,
    queryFn: async () => {
      const [open, failed] = await Promise.all([
        fetchNativeProjectJobs(goSvcClient.job, organizationSlug, projectId, {
          open: true,
          limit: PROJECT_OVERVIEW_OPEN_JOBS_LIMIT,
        }),
        fetchNativeProjectJobs(goSvcClient.job, organizationSlug, projectId, {
          status: "failed",
          limit: PROJECT_OVERVIEW_OPEN_JOBS_LIMIT,
        }),
      ]);
      return [...open, ...failed] as ApiJob[];
    },
  });
}
