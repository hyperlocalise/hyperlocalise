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

import { jobReferenceFilesQueryKey } from "@/lib/go-svc/job-reference-files";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

/** The files that go with a job, for people to read. A null job has none. */
export function useJobReferenceFiles(organizationSlug: string, jobId: string | null) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: jobReferenceFilesQueryKey(organizationSlug, jobId ?? ""),
    queryFn: async () =>
      (await client.job.listReferenceFiles(organizationSlug, jobId as string)).files,
    enabled: Boolean(organizationSlug && jobId),
    staleTime: 30_000,
  });
}
