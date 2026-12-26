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
import { useEffect, useMemo, useState } from "react";
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { projectLocaleProgressQueryOptions } from "@/lib/projects/use-project-locale-progress";
import { useWorkspaceQaReports } from "@/lib/qa/use-workspace-qa-reports";
import { summarizeQaAttention } from "@/packages/qa/following-scans/qa-attention";
import type {
  OverviewWorkload,
  WorkspaceOverviewSnapshot,
} from "@/packages/workspace/viewing-overview/overview";
import {
  OVERVIEW_ASSIGNMENT_LIMIT,
  OVERVIEW_COMPLETION_PROJECT_LIMIT,
  completedLanguageCount,
  resolveGetStarted,
  mergeOverviewRisks,
  mergeOverviewWork,
  resolveOverviewClear,
  resolveOverviewMode,
  summarizeOverviewProgress,
  type OverviewAdaptiveState,
  type OverviewLoadState,
  type OverviewLoadable,
  type OverviewProgressState,
  type OverviewViewer,
} from "@/packages/workspace/viewing-overview/overview-mode";

import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { useActiveTmsProvider } from "../../_hooks/use-active-tms-provider";
import { jobsPageContentMessages } from "../../jobs/_components/jobs-page-content.messages";
import {
  fetchTmsWorkspaceJobs,
  fetchUnfinishedJobs,
  nativeJobsQueryKey,
  tmsJobsQueryKey,
  toJobRows,
  toNativeJobRows,
} from "../../jobs/_components/workspace-jobs-query";
import {
  openWorkFromJobs,
  risksFromJobs,
  selectOverviewAssignments,
  toOverviewAssignment,
} from "./overview-jobs";

/** Due labels move on with this clock, between loads too. */
const CLOCK_INTERVAL_MS = 60_000;
/** Work becomes late without anyone changing it, so what depends on deadlines is read again. */
const REFRESH_INTERVAL_MS = 2 * 60_000;
/** Lists read live from the connected provider, which limits how often it may be asked. */
const PROVIDER_REFRESH_INTERVAL_MS = 5 * 60_000;

const NO_WORKLOAD: ReadonlyMap<string, OverviewWorkload> = new Map();

export const overviewSectionQueryKey = (organizationSlug: string, section: string) =>
  ["workspace-overview", organizationSlug, section] as const;

export function overviewQueryError(error: unknown): Error {
  return new Error(goSvcErrorMessage(error, "Couldn't load the workspace overview"), {
    cause: error,
  });
}

async function loadOverviewSection<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    throw overviewQueryError(error);
  }
}

function toLoadable<T>(query: UseQueryResult<T>): OverviewLoadable<T> {
  return { data: query.data, isLoading: query.isLoading, isError: query.isError };
}

function loadState(query: { isLoading: boolean; isError: boolean }): OverviewLoadState {
  return { isLoading: query.isLoading, isError: query.isError };
}

function progressState(
  query: UseQueryResult<Parameters<typeof summarizeOverviewProgress>[0]>,
): OverviewProgressState {
  if (query.isLoadingError) return { status: "unavailable" };
  if (!query.data) return { status: "loading" };
  const progress = summarizeOverviewProgress(query.data);
  return progress ? { status: "ready", progress } : { status: "unavailable" };
}

export function useOverviewAdaptiveState({
  organizationSlug,
  viewer,
  automationsEnabled,
  queriesEnabled,
  metricsQuery,
  liveProjectsQuery,
  previewProjectIds,
  getStartedMarks,
}: {
  organizationSlug: string;
  viewer: OverviewViewer;
  automationsEnabled: boolean;
  queriesEnabled: boolean;
  metricsQuery: UseQueryResult<WorkspaceOverviewSnapshot["metrics"]>;
  liveProjectsQuery: OverviewLoadable<{ id: string }[]>;
  previewProjectIds: readonly string[];
  /** What the account remembers about Get started, or null while the account loads. */
  getStartedMarks: { isHidden: boolean; hasDownloaded: boolean } | null;
}): OverviewAdaptiveState {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), CLOCK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);
  const loadTmsJobsFailedMessage = intl.formatMessage(jobsPageContentMessages.loadTmsJobsFailed);

  const summaryQuery = useQuery({
    queryKey: overviewSectionQueryKey(organizationSlug, "summary"),
    refetchInterval: REFRESH_INTERVAL_MS,
    queryFn: () =>
      loadOverviewSection(
        async () => (await goSvcClient.overview.summary(organizationSlug)).summary,
      ),
  });
  const risksQuery = useQuery({
    queryKey: overviewSectionQueryKey(organizationSlug, "risks"),
    refetchInterval: REFRESH_INTERVAL_MS,
    queryFn: () =>
      loadOverviewSection(async () => (await goSvcClient.overview.risks(organizationSlug)).risks),
  });
  const qaQuery = useWorkspaceQaReports(organizationSlug);

  // Connected work: the provider's own list is fresher than what was last stored.
  const externalTmsEnabled = useExternalTmsEnabled();
  const activeProviderQuery = useActiveTmsProvider(organizationSlug);
  const hasProvider = Boolean(activeProviderQuery.data);
  const connectedJobsQuery = useQuery({
    queryKey: tmsJobsQueryKey(organizationSlug, { scope: "all" }),
    enabled: hasProvider,
    refetchInterval: PROVIDER_REFRESH_INTERVAL_MS,
    queryFn: () =>
      fetchTmsWorkspaceJobs(goSvcClient.tms, organizationSlug, loadTmsJobsFailedMessage),
  });

  const assignedNativeQuery = useQuery({
    queryKey: [
      ...nativeJobsQueryKey(organizationSlug, { scope: "personal", statusFilter: "all" }),
      "assigned",
      "unfinished",
    ],
    enabled: viewer.isContributor,
    refetchInterval: REFRESH_INTERVAL_MS,
    queryFn: () => fetchUnfinishedJobs(goSvcClient.job, organizationSlug, "assigned"),
  });
  const assignedConnectedQuery = useQuery({
    queryKey: tmsJobsQueryKey(organizationSlug, { scope: "personal" }),
    enabled: externalTmsEnabled && viewer.isContributor,
    refetchInterval: PROVIDER_REFRESH_INTERVAL_MS,
    queryFn: () =>
      fetchTmsWorkspaceJobs(goSvcClient.tms, organizationSlug, loadTmsJobsFailedMessage, true),
  });

  // Never behind the data on the page.
  const now = Math.max(
    clock,
    summaryQuery.dataUpdatedAt,
    risksQuery.dataUpdatedAt,
    assignedNativeQuery.dataUpdatedAt,
  );

  const connected = useMemo(() => {
    if (!hasProvider || connectedJobsQuery.isError || !connectedJobsQuery.data) return null;
    const jobs = toJobRows(connectedJobsQuery.data);
    return {
      work: openWorkFromJobs(jobs, now),
      risks: risksFromJobs(organizationSlug, jobs, now),
    };
  }, [connectedJobsQuery.data, connectedJobsQuery.isError, hasProvider, now, organizationSlug]);

  const work = summaryQuery.data
    ? mergeOverviewWork(summaryQuery.data, connected?.work)
    : undefined;
  const risks = {
    ...toLoadable(risksQuery),
    data: risksQuery.data ? mergeOverviewRisks(risksQuery.data, connected?.risks) : undefined,
  };

  const assignedJobs = useMemo(
    () =>
      selectOverviewAssignments(
        [
          ...toNativeJobRows(toJobRows(assignedNativeQuery.data?.jobs ?? [])),
          ...toJobRows(assignedConnectedQuery.data ?? []),
        ],
        now,
      ),
    [assignedConnectedQuery.data, assignedNativeQuery.data, now],
  );
  const hasAssignments = viewer.isContributor && assignedJobs.length > 0;

  const workloadJobIds = assignedJobs
    .slice(0, OVERVIEW_ASSIGNMENT_LIMIT)
    .filter((job) => !job.externalProviderKind)
    .map((job) => job.id);
  const workloadQuery = useQuery({
    queryKey: [...overviewSectionQueryKey(organizationSlug, "workload"), workloadJobIds],
    enabled: hasAssignments && workloadJobIds.length > 0,
    queryFn: () =>
      loadOverviewSection(async () => {
        const body = await goSvcClient.overview.workload(organizationSlug, workloadJobIds);
        return body.workload;
      }),
  });
  const workloadByJobId = useMemo(
    () =>
      workloadQuery.data
        ? new Map(workloadQuery.data.map((item) => [item.jobId, item]))
        : NO_WORKLOAD,
    [workloadQuery.data],
  );

  const assignments = useMemo(
    () =>
      assignedJobs.map((job) =>
        toOverviewAssignment(organizationSlug, job, workloadByJobId.get(job.id), intl),
      ),
    [assignedJobs, intl, organizationSlug, workloadByJobId],
  );

  const personalQuery = useQuery({
    queryKey: overviewSectionQueryKey(organizationSlug, "personal"),
    enabled: viewer.isContributor,
    queryFn: () =>
      loadOverviewSection(
        async () => (await goSvcClient.overview.personal(organizationSlug)).personal,
      ),
  });

  const allProjectIds = useMemo(() => {
    if (!summaryQuery.data) return null;
    const { projectIds, projectCount } = summaryQuery.data;
    const ids = [
      ...new Set([...projectIds, ...(liveProjectsQuery.data ?? []).map((project) => project.id)]),
    ];
    // The service lists only the first projects of a large workspace.
    return projectCount > projectIds.length || ids.length > OVERVIEW_COMPLETION_PROJECT_LIMIT
      ? null
      : ids;
  }, [liveProjectsQuery.data, summaryQuery.data]);

  const clear = resolveOverviewClear({
    work: { ...toLoadable(summaryQuery), data: work },
    risks,
    connectedJobs: {
      isLoading: activeProviderQuery.isLoading || (hasProvider && connectedJobsQuery.isLoading),
      isError: activeProviderQuery.isError || (hasProvider && connectedJobsQuery.isError),
    },
    liveProjects: loadState(liveProjectsQuery),
    openQueries: queriesEnabled
      ? { ...toLoadable(metricsQuery), data: metricsQuery.data?.issues.open }
      : null,
    failedAutomations: automationsEnabled
      ? { ...toLoadable(summaryQuery), data: summaryQuery.data?.failedAutomations }
      : null,
    qa: {
      ...toLoadable(qaQuery),
      data: qaQuery.data ? summarizeQaAttention(qaQuery.data.reports) : undefined,
    },
    projectIds: allProjectIds,
  });

  // Every project is read only once nothing else is open; otherwise just the projects shown.
  const completionIds = clear === "clear" && allProjectIds ? allProjectIds : [];
  const progressIds = [...new Set([...previewProjectIds, ...completionIds])];
  const progressQueries = useQueries({
    queries: progressIds.map((projectId) =>
      projectLocaleProgressQueryOptions(goSvcClient, organizationSlug, projectId),
    ),
  });
  const progressByProjectId = new Map(
    progressIds.map((projectId, index) => [projectId, progressState(progressQueries[index]!)]),
  );

  const getStarted =
    summaryQuery.data && getStartedMarks && !getStartedMarks.isHidden
      ? resolveGetStarted(summaryQuery.data, liveProjectsQuery, viewer, getStartedMarks)
      : null;

  const mode = resolveOverviewMode({
    viewer,
    summary: {
      ...toLoadable(summaryQuery),
      // Hidden steps must not show for a moment, nor an empty page before the steps do.
      isLoading: summaryQuery.isLoading || getStartedMarks === null,
    },
    getStarted,
    liveProjects: liveProjectsQuery,
    work,
    risks,
    assignments: {
      data: assignments,
      isLoading: assignedNativeQuery.isLoading || assignedConnectedQuery.isLoading,
      isError: assignedNativeQuery.isLoadingError || assignedConnectedQuery.isLoadingError,
      isCapped: assignedNativeQuery.data?.isCapped ?? false,
      // The assignments already loaded stay; the page says they may be out of date.
      isOutdated: assignedNativeQuery.isRefetchError || assignedConnectedQuery.isRefetchError,
    },
    clear,
    completedLanguages: completedLanguageCount(
      completionIds.map((id) => progressByProjectId.get(id) ?? { status: "loading" }),
    ),
  });

  return {
    mode,
    getStarted,
    now,
    summary: summaryQuery.data,
    personal: toLoadable(personalQuery),
    progressByProjectId,
    retryAttention: () => void risksQuery.refetch(),
    retryAssignments: () => {
      if (assignedNativeQuery.isError) void assignedNativeQuery.refetch();
      if (assignedConnectedQuery.isError) void assignedConnectedQuery.refetch();
    },
    retryPersonal: () => void personalQuery.refetch(),
  };
}
