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
import { hashKey } from "@tanstack/react-query";

import type { GoSvcJobApi, GoSvcJobListQuery } from "@/lib/go-svc/go-svc-job-api";
import type { FieldFilter } from "@/packages/custom-fields/listing-by-fields/field-list";
import {
  writeFieldSort,
  type FieldSort,
} from "@/packages/custom-fields/listing-by-fields/field-table-view";
import { dueQueryValues, type JobPlanFilter } from "@/packages/jobs/tracking-jobs/job-plan-filter";
import { isNativeWorkspaceJob } from "@/lib/projects/workspace-resource-capabilities";
import type { GoSvcTmsApi } from "@/lib/go-svc/go-svc-tms-api";
import { loadTmsLiveList } from "@/lib/providers/jobs/tms-provider-list-fetch";

import type { ApiJob, JobRow, JobsScope, JobsStatusFilter } from "./job-row";

/** Narrows native jobs by the workspace's own fields, and sorts them by a field or a column. */
export type JobFieldQuery = { filters: readonly FieldFilter[]; sort: FieldSort | null };

export const fieldQueryParams = (fields: JobFieldQuery | undefined) => ({
  ...(fields?.filters.length
    ? { field: fields.filters.map(({ fieldId, value }) => `${fieldId}:${value}`) }
    : {}),
  ...(fields?.sort ? { sortField: writeFieldSort(fields.sort) } : {}),
});

/** The languages, people, due dates and progress of native jobs, as the service takes them. */
export type JobPlanQuery = Pick<GoSvcJobListQuery, "locale" | "assignee" | "due" | "progress">;

export function planQueryParams(
  { locales, assignees, due, progress }: JobPlanFilter,
  now: number,
  timeZone: string,
): JobPlanQuery {
  return {
    ...(locales.length > 0 ? { locale: [...locales] } : {}),
    ...(assignees.length > 0 ? { assignee: [...assignees] } : {}),
    ...(due.length > 0 ? { due: dueQueryValues(due, now, timeZone) } : {}),
    ...(progress.length > 0 ? { progress: [...progress] } : {}),
  };
}

/** Shared by the job pages and the workspace overview, so both read one cached list. */
export function nativeJobsQueryKey(
  organizationSlug: string,
  input: {
    scope: JobsScope;
    statusFilter: JobsStatusFilter;
    projectId?: string;
    availableOnly?: boolean;
    fields?: JobFieldQuery;
    plan?: JobPlanQuery;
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
    ...(input.fields?.filters.length ? [{ filters: input.fields.filters }] : []),
    ...(input.plan && Object.keys(input.plan).length > 0 ? [input.plan] : []),
    ...(input.fields?.sort ? [{ sort: input.fields.sort }] : []),
  ] as const;
}

const withoutSort = (key: readonly unknown[]) =>
  hashKey(key.filter((part) => !(typeof part === "object" && part !== null && "sort" in part)));

/** Whether two keys are of the same jobs in another order. The list can then stay in view. */
export function sameJobsInAnotherOrder(
  key: readonly unknown[] | undefined,
  other: readonly unknown[],
) {
  return key !== undefined && withoutSort(key) === withoutSort(other);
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

/** The most jobs the service returns in one list. */
export const NATIVE_JOBS_LIMIT = 100;

/**
 * Unfinished jobs, failed ones included: the person's assignments, the ones they created, or all
 * those of the workspace or a project.
 * Finished work is left out by the service, so it cannot push an older open job past the limit.
 */
export async function fetchUnfinishedJobs(
  jobApi: GoSvcJobApi,
  organizationSlug: string,
  relationship?: "assigned" | "created",
  plan?: JobPlanQuery,
  projectId?: string,
) {
  const query = {
    ...plan,
    limit: NATIVE_JOBS_LIMIT,
    ...(relationship ? { relationship } : {}),
  } as const;
  const list = (state: { open: true } | { status: "failed" }) =>
    projectId
      ? jobApi.listProject<JobListResponse>(organizationSlug, projectId, { ...query, ...state })
      : jobApi.list<JobListResponse>(organizationSlug, { ...query, ...state });
  const [open, failed] = await Promise.all([list({ open: true }), list({ status: "failed" })]);
  // A job can change status between the two reads.
  const jobs = new Map([...open.jobs, ...failed.jobs].map((job) => [job.id, job]));
  return {
    jobs: [...jobs.values()],
    isCapped: open.jobs.length >= NATIVE_JOBS_LIMIT || failed.jobs.length >= NATIVE_JOBS_LIMIT,
  };
}

/**
 * One list of My jobs: the person's most recently updated jobs. The service returns at most 100, so
 * when it returns that many, unfinished and failed work is read on its own too. Otherwise a hundred
 * finished jobs would hide an older one that is still open.
 */
export async function fetchMyNativeJobs(
  jobApi: GoSvcJobApi,
  organizationSlug: string,
  statusFilter: JobsStatusFilter,
  relationship: "assigned" | "created",
  plan?: JobPlanQuery,
) {
  const recent = await fetchNativeWorkspaceJobs(
    jobApi,
    organizationSlug,
    statusFilter,
    relationship,
    undefined,
    plan,
  );
  if (statusFilter !== "all" || recent.length < NATIVE_JOBS_LIMIT) return recent;
  const unfinished = await fetchUnfinishedJobs(jobApi, organizationSlug, relationship, plan);
  // The newer answer wins for a job that both have.
  return [...new Map([...recent, ...unfinished.jobs].map((job) => [job.id, job])).values()];
}

export async function fetchNativeWorkspaceJobs(
  jobApi: GoSvcJobApi,
  organizationSlug: string,
  statusFilter: JobsStatusFilter,
  relationship?: "assigned" | "created" | "available",
  fields?: JobFieldQuery,
  plan?: JobPlanQuery,
  after?: string,
) {
  const body = await jobApi.list<JobListResponse>(organizationSlug, {
    ...plan,
    ...(after === undefined ? {} : { after }),
    limit: NATIVE_JOBS_LIMIT,
    ...fieldQueryParams(fields),
    ...(relationship ? { relationship } : {}),
    ...(statusFilter === "all" ? {} : { status: statusFilter }),
  });
  return body.jobs;
}

export async function fetchTmsWorkspaceJobs(
  tmsApi: GoSvcTmsApi,
  organizationSlug: string,
  loadTmsJobsFailedMessage: string,
  mine = false,
) {
  return loadTmsLiveList(
    async () => (await tmsApi.listJobs<JobListResponse>(organizationSlug, { mine })).jobs,
    loadTmsJobsFailedMessage,
  );
}
