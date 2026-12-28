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

import { useAppShellBreadcrumbOverride } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseProviderJobId } from "@/lib/providers/jobs/tms-provider-resource-id";
import type { TmsProviderLiveJobDetail } from "@/lib/providers/jobs/tms-provider-live";

import { jobRecordName } from "../../_components/job-detail-layout-helpers";
import type { JobDetailRecord } from "../../_components/job-detail-types";

/** Names the job in the path of its editor. The address has only its ID, which stays until then. */
export function useJobNameInPath({
  organizationSlug,
  jobId,
}: {
  organizationSlug: string;
  jobId: string;
}) {
  const { client } = useGoSvcClient();
  const nameQuery = useQuery({
    queryKey: ["job-name", organizationSlug, jobId],
    queryFn: async () => {
      if (parseProviderJobId(jobId)) {
        const { job } = await client.tms.getJob<TmsProviderLiveJobDetail>(organizationSlug, jobId);
        return job.externalTitle;
      }
      const { job } = await client.job.get<JobDetailRecord>(organizationSlug, jobId);
      return jobRecordName(job);
    },
    staleTime: 60_000,
  });

  useAppShellBreadcrumbOverride({
    id: "job-name",
    matchSegment: `/jobs/${encodeURIComponent(jobId)}`,
    label: nameQuery.data || jobId,
    isLoading: nameQuery.isLoading,
  });
}
