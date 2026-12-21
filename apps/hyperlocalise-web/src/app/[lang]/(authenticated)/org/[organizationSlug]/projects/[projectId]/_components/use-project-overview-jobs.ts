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

/**
 * Language status and the focus panel read open jobs from this list, so it fetches more than
 * the five recent activity shows.
 */
export const PROJECT_OVERVIEW_JOBS_FETCH_LIMIT = 50;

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
