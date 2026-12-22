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
import { apiClient } from "@/lib/api-client-instance";
import type { GoSvcJobApi } from "@/lib/go-svc/go-svc-job-api";
import { isNativeWorkspaceJob } from "@/lib/projects/workspace-resource-capabilities";
import { readTmsProviderListResponse } from "@/lib/providers/jobs/tms-provider-list-fetch";

import type { ApiJob, JobRow, JobsScope, JobsStatusFilter } from "./jobs-page-view";

/** Shared by the job pages and the workspace overview, so both read one cached list. */
export function nativeJobsQueryKey(
  organizationSlug: string,
  input: {
    scope: JobsScope;
    statusFilter: JobsStatusFilter;
    projectId?: string;
    availableOnly?: boolean;
  },
) {
  return [
    "jobs",
    organizationSlug,
    "native",
    input.scope,
    input.statusFilter,
    input.projectId ?? "workspace",
    input.availableOnly ? "available" : "all",
  ] as const;
}

export function tmsJobsQueryKey(
  organizationSlug: string,
  input: { scope: JobsScope; projectId?: string },
) {
  return [
    "jobs",
    organizationSlug,
    "tms-live",
    input.scope,
    input.projectId ?? "workspace",
  ] as const;
}

export type JobListResponse = ApiJob & { projectName?: string | null };

export function toJobRows(jobs: JobListResponse[]): JobRow[] {
  return jobs.map((job) => ({
    ...job,
    projectName: job.projectName ?? null,
  }));
}

export function toNativeJobRows(jobs: JobRow[]): JobRow[] {
  return jobs.filter(isNativeWorkspaceJob);
}

export async function fetchNativeWorkspaceJobs(
  jobApi: GoSvcJobApi,
  organizationSlug: string,
  statusFilter: JobsStatusFilter,
  relationship?: "assigned" | "created" | "available",
) {
  const body = await jobApi.list<JobListResponse>(organizationSlug, {
    limit: 100,
    ...(relationship ? { relationship } : {}),
    ...(statusFilter === "all" ? {} : { status: statusFilter }),
  });
  return body.jobs;
}

export async function fetchTmsWorkspaceJobs(
  organizationSlug: string,
  loadTmsJobsFailedMessage: string,
  mine = false,
) {
  const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].jobs.$get({
    param: { organizationSlug },
    query: { mine: mine ? "true" : "false", recent: "false" },
  });

  return readTmsProviderListResponse<JobListResponse>(response, "jobs", loadTmsJobsFailedMessage);
}
