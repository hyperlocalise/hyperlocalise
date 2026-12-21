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
import { useMemo } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCustomer } from "autumn-js/react";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { resolveAiCreditMeter } from "@/lib/billing/plan-usage";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { JobEventRecord } from "@/lib/job-events/job-events-contract";
import type { WorkspaceQaReportRow } from "@/lib/qa/qa-report-client";
import { useWorkspaceQaReports } from "@/lib/qa/use-workspace-qa-reports";

import type { ApiJob } from "../../../jobs/_components/jobs-page-view";

import {
  summarizeJobProgress,
  type JobProgressSummary,
  type QaAttention,
} from "./project-overview-focus-model";
import { fetchAllProjectFiles } from "./agent-translation-jobs";

/** Running agent jobs report progress through job events; poll them this often. */
export const AGENT_PROGRESS_REFETCH_MS = 5_000;

export function useJobEvents(organizationSlug: string, jobId: string | null) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: ["job-events", organizationSlug, jobId],
    enabled: Boolean(jobId),
    queryFn: async () => (await client.job.listEvents(organizationSlug, jobId!)).events,
  });
}

/** Proposal counts for agent jobs, summed from their latest `locale_progress` events. */
export function useAgentJobProgress(
  organizationSlug: string,
  jobs: readonly ApiJob[],
): JobProgressSummary | null {
  const { client } = useGoSvcClient();
  const results = useQueries({
    queries: jobs.map((job) => ({
      queryKey: ["job-events", organizationSlug, job.id],
      queryFn: async (): Promise<JobEventRecord[]> =>
        (await client.job.listEvents(organizationSlug, job.id)).events,
      refetchInterval:
        job.status === "running" || job.status === "queued" ? AGENT_PROGRESS_REFETCH_MS : false,
    })),
  });
  const data = results.map((result) => result.data);
  return useMemo(() => {
    const loaded = data.filter((events): events is JobEventRecord[] => Boolean(events));
    return loaded.length > 0 ? summarizeJobProgress(loaded) : null;
    // `data` is a new array each render; its items keep their identity until they refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, data);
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
  options: { enabled: boolean },
) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: ["project-files", organizationSlug, projectId, "overview"],
    enabled: options.enabled,
    queryFn: () =>
      fetchAllProjectFiles(
        async (page) =>
          (await client.project.files(organizationSlug, projectId, page))
            .files as ProjectFileRecord[],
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

/** Retries a whole job. go-svc reuses the translations the failed run already saved. */
export function useRetryJob(organizationSlug: string, projectId: string) {
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (jobId: string) => client.job.retry<ApiJob>(organizationSlug, jobId),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["project-overview-jobs", organizationSlug, projectId],
        }),
        queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
      ]),
  });
}
