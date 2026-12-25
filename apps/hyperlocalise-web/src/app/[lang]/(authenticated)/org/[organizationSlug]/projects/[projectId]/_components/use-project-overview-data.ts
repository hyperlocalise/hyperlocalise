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
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCustomer } from "autumn-js/react";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { resolveAiCreditMeter } from "@/lib/billing/plan-usage";
import { projectSourceReviewQueryKey } from "@/lib/projects/source-review/source-review-query";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";
import type { JobEventRecord } from "@/lib/job-events/job-events-contract";
import type { WorkspaceQaReportRow } from "@/packages/qa/following-scans/qa-report";
import { useWorkspaceQaReports } from "@/lib/qa/use-workspace-qa-reports";

import type { ApiJob } from "../../../jobs/_components/job-row";

import { useProjectContentSources } from "../sync/_components/use-project-content-sources";
import {
  projectSyncsOf,
  summarizeJobProgress,
  type JobProgressSummary,
  type QaAttention,
} from "./project-overview-focus-model";
import type { OverviewJob } from "./project-overview-languages-model";
import { fetchAllProjectFiles } from "./agent-translation-jobs";

/** Running agent jobs report progress through job events; poll them this often without live sync. */
export const AGENT_PROGRESS_REFETCH_MS = 5_000;

export function useJobEvents(organizationSlug: string, jobId: string | null) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: ["job-events", organizationSlug, jobId],
    enabled: Boolean(jobId),
    queryFn: async () => (await client.job.listEvents(organizationSlug, jobId!)).events,
  });
}

const JOB_END_EVENTS = new Set<JobEventRecord["type"]>([
  "job_succeeded",
  "job_failed",
  "job_cancelled",
  "job_marked_failed",
  "job_marked_done",
]);

const isAtWork = (job: ApiJob) => job.status === "running" || job.status === "queued";

function latestEvent(events: readonly JobEventRecord[]) {
  return events.reduce<JobEventRecord | null>(
    (latest, event) => (!latest || event.createdAt > latest.createdAt ? event : latest),
    null,
  );
}

/**
 * Proposal counts for agent jobs, summed from their latest `locale_progress` events. The events
 * are followed while a job runs; when they show a language or the job finishing, the job list and
 * language progress are refreshed too, so the overview moves on to the result.
 */
export function useAgentJobProgress(
  organizationSlug: string,
  projectId: string,
  jobs: readonly ApiJob[],
): JobProgressSummary | null {
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();
  const [isLive, setIsLive] = useState(false);
  const runningIds = jobs.filter(isAtWork).map((job) => job.id);
  useProjectStatusChanges({
    projectId,
    kind: "jobs",
    ids: runningIds,
    enabled: runningIds.length > 0,
    onChange: (jobIds) => {
      for (const jobId of jobIds)
        void queryClient.invalidateQueries({ queryKey: ["job-events", organizationSlug, jobId] });
    },
    onLive: setIsLive,
  });
  const results = useQueries({
    queries: jobs.map((job) => ({
      queryKey: ["job-events", organizationSlug, job.id],
      queryFn: async (): Promise<JobEventRecord[]> =>
        (await client.job.listEvents(organizationSlug, job.id)).events,
      refetchInterval: (query: { state: { status: string } }) =>
        isAtWork(job) ? livePollInterval(isLive, query, AGENT_PROGRESS_REFETCH_MS) : false,
    })),
  });
  const data = results.map((result) => result.data);

  let ended = false;
  const signature = jobs
    .map((job, index) => {
      const events = data[index];
      if (!events) return "";
      const latest = latestEvent(events);
      // The list still says running, but the job has already finished.
      if (isAtWork(job) && latest && JOB_END_EVENTS.has(latest.type)) {
        ended = true;
      }
      const settledLocales = events.filter(
        (event) => event.type === "locale_completed" || event.type === "locale_failed",
      ).length;
      return `${job.id}:${settledLocales}:${latest?.id ?? ""}`;
    })
    .join("|");
  const previousSignature = useRef<string | null>(null);
  useEffect(() => {
    const changed = previousSignature.current !== null && previousSignature.current !== signature;
    previousSignature.current = signature;
    if (!changed && !ended) return;
    void queryClient.invalidateQueries({ queryKey: ["project-overview-jobs", organizationSlug] });
    void queryClient.invalidateQueries({ queryKey: ["project-locale-progress", organizationSlug] });
    void queryClient.invalidateQueries({ queryKey: ["project-source-changes", organizationSlug] });
  }, [ended, organizationSlug, queryClient, signature]);

  return useMemo(() => {
    const loaded = data.filter((events): events is JobEventRecord[] => Boolean(events));
    return loaded.length > 0 ? summarizeJobProgress(loaded) : null;
    // `data` is a new array each render; its items keep their identity until they refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, data);
}

/**
 * Marks queued jobs that were retried. A retry puts the failed job itself back in the queue, so
 * only its `job_retried` event tells it apart from a job that was queued for the first time.
 */
export function useRetriedJobs(organizationSlug: string, jobs: readonly ApiJob[]): OverviewJob[] {
  const { client } = useGoSvcClient();
  const queued = jobs.filter((job) => job.status === "queued");
  const results = useQueries({
    queries: queued.map((job) => ({
      queryKey: ["job-events", organizationSlug, job.id],
      queryFn: async (): Promise<JobEventRecord[]> =>
        (await client.job.listEvents(organizationSlug, job.id)).events,
    })),
  });
  const retriedKey = queued
    .filter((_, index) => results[index]?.data?.some((event) => event.type === "job_retried"))
    .map((job) => job.id)
    .join(",");
  return useMemo(() => {
    if (!retriedKey) return [...jobs];
    const retried = new Set(retriedKey.split(","));
    return jobs.map((job) => (retried.has(job.id) ? { ...job, retried: true } : job));
  }, [jobs, retriedKey]);
}

/** QA errors of the project's latest successful scan, by locale and most common check. */
export function qaAttentionFromRow(row: WorkspaceQaReportRow | undefined): QaAttention | null {
  if (!row) return null;
  const report = row.report?.status === "succeeded" ? row.report : null;
  const errorCount = report?.errorCount ?? row.previousSuccessful?.errorCount ?? 0;
  if (errorCount === 0) return null;
  const byLocale = Object.entries(report?.summary.byLocale ?? {})
    .filter(([, count]) => count > 0)
    .toSorted((left, right) => right[1] - left[1]);
  const topCheckType =
    Object.entries(report?.summary.byCheckType ?? {})
      .filter(([, count]) => count > 0)
      .toSorted((left, right) => right[1] - left[1])
      .at(0)?.[0] ?? null;
  return { errorCount, locales: byLocale.map(([locale]) => locale), topCheckType };
}

export function useProjectQaAttention(
  organizationSlug: string,
  projectId: string,
  options: { enabled: boolean },
) {
  const query = useWorkspaceQaReports(organizationSlug, { enabled: options.enabled });
  return useMemo(
    () => qaAttentionFromRow(query.data?.reports.find((row) => row.projectId === projectId)),
    [projectId, query.data],
  );
}

/** True when the workspace has a metered AI allowance and none of it is left. */
export function useAiCreditsExhausted() {
  const { data: customer } = useCustomer();
  const meter = resolveAiCreditMeter(customer?.balances);
  return Boolean(meter && !meter.unlimited && meter.remaining <= 0);
}

export function useAiCreditMeter() {
  const { data: customer } = useCustomer();
  return resolveAiCreditMeter(customer?.balances);
}

export function useProjectFiles(
  organizationSlug: string,
  projectId: string,
  options: { enabled: boolean; branch: string | null },
) {
  const { client } = useGoSvcClient();
  const branch = options.branch?.trim() || null;
  return useQuery({
    queryKey: ["project-files", organizationSlug, projectId, "overview", branch],
    enabled: options.enabled,
    queryFn: () =>
      fetchAllProjectFiles(
        async (page) =>
          (
            await client.project.files(organizationSlug, projectId, {
              ...page,
              ...(branch ? { branch } : {}),
            })
          ).files as ProjectFileRecord[],
      ),
  });
}

export function useLocaleFileProgress(
  organizationSlug: string,
  projectId: string,
  locale: string | null,
  options: { enabled: boolean; branch: string | null },
) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: ["project-file-progress", organizationSlug, projectId, locale, options.branch],
    enabled: options.enabled && Boolean(locale),
    queryFn: async () =>
      (
        await client.project.fileProgress(organizationSlug, projectId, locale!, {
          branch: options.branch,
        })
      ).files,
  });
}

/** What the last content sync or upload changed in the source, for native projects. */
export function useProjectSourceChanges(
  organizationSlug: string,
  projectId: string,
  options: { enabled: boolean; branch: string | null },
) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: ["project-source-changes", organizationSlug, projectId, options.branch],
    enabled: options.enabled,
    // Syncs run in the background, so read it again on every visit.
    staleTime: 0,
    // Without it the page still offers the whole project's work, so do not keep people waiting.
    retry: 1,
    queryFn: async () =>
      (await client.project.sourceChanges(organizationSlug, projectId, { branch: options.branch }))
        .sourceChanges,
  });
}

/**
 * The syncs that feed the whole project. When one of them brings content in, the numbers that the
 * overview shows are read again.
 */
export function useProjectSyncs(
  organizationSlug: string,
  projectId: string,
  options: { enabled: boolean },
) {
  const queryClient = useQueryClient();
  const { data } = useProjectContentSources(organizationSlug, projectId, options);
  const syncs = useMemo(() => projectSyncsOf(data?.sources ?? []), [data]);
  const signature = data ? syncs.map((sync) => `${sync.id}:${sync.lastSyncedAt}`).join("|") : null;
  const previousSignature = useRef<string | null>(null);
  useEffect(() => {
    const changed = previousSignature.current !== null && previousSignature.current !== signature;
    previousSignature.current = signature;
    if (!changed) return;
    void queryClient.invalidateQueries({ queryKey: ["project-locale-progress", organizationSlug] });
    void queryClient.invalidateQueries({ queryKey: ["project-source-changes", organizationSlug] });
  }, [organizationSlug, queryClient, signature]);
  return syncs;
}

/** How many strings of the branch wait for their source text to be approved. */
export function useProjectSourceReview(
  organizationSlug: string,
  projectId: string,
  options: { enabled: boolean; branch: string | null },
) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: [...projectSourceReviewQueryKey(organizationSlug, projectId), options.branch],
    enabled: options.enabled,
    // Uploads and other people's approvals change it, so read it again on every visit.
    staleTime: 0,
    retry: 1,
    queryFn: async () =>
      (await client.project.sourceReview(organizationSlug, projectId, options.branch)).sourceReview,
  });
}

/** Retries a job, or only its languages that did not finish. go-svc reuses the translations the failed run already saved. */
export function useRetryJob(organizationSlug: string, projectId: string) {
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ jobId, scope }: { jobId: string; scope?: "remaining" }) =>
      client.job.retry<ApiJob>(organizationSlug, jobId, { scope }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["project-overview-jobs", organizationSlug, projectId],
        }),
        queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
      ]),
  });
}
