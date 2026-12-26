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
import type { GoSvcClient } from "./go-svc-client";
import type { GoSvcJobReferenceFile } from "./go-svc-job-api";

export function jobReferenceFilesQueryKey(organizationSlug: string, jobId: string) {
  return ["job-reference-files", organizationSlug, jobId] as const;
}

/** Downloads one of a job's reference files. */
export async function fetchJobReferenceFile(
  client: Pick<GoSvcClient, "job">,
  organizationSlug: string,
  jobId: string,
  file: Pick<GoSvcJobReferenceFile, "id">,
): Promise<Blob> {
  const link = await client.job.referenceFileDownloadUrl(organizationSlug, jobId, file.id);
  const response = await fetch(link.url);
  if (!response.ok) throw new Error(`Download failed with status ${response.status}`);
  return await response.blob();
}
