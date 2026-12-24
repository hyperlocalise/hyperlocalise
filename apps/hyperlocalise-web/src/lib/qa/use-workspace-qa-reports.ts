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
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";
import { createWorkspaceQaReportClient, type WorkspaceQaReportRow } from "./qa-report-client";

const QA_REPORTS_STALE_TIME_MS = 60_000;
const QA_IN_PROGRESS_REFETCH_MS = 2000;
/** Live sync is silent while a scan makes no progress, so still read now and then if it is stuck. */
const LIVE_SCAN_CHECK_MS = 5 * 60_000;

const isScanning = (row: WorkspaceQaReportRow) =>
  ["running", "queued"].includes(row.report?.status ?? "");

export function workspaceQaReportsQueryKey(organizationSlug: string) {
  return ["workspace-qa-reports", organizationSlug] as const;
}

export function workspaceQaReportsRefetchInterval(
  rows: WorkspaceQaReportRow[] | undefined,
): number | false {
  return rows?.some(isScanning) ? QA_IN_PROGRESS_REFETCH_MS : false;
}

/**
 * Each project's latest scan. While one project is scanned, live sync says when to read again. It
 * covers one project at a time, so with more of them, or without it, the list is polled.
 */
export function useWorkspaceQaReports(
  organizationSlug: string,
  options: {
    enabled?: boolean;
    staleTime?: number;
    refetchInterval?: (rows: WorkspaceQaReportRow[] | undefined) => number | false;
  } = {},
) {
  const { client } = useGoSvcClient();
  const api = useMemo(() => createWorkspaceQaReportClient(client), [client]);
  const { refetchInterval } = options;

  const queryClient = useQueryClient();
  const queryKey = workspaceQaReportsQueryKey(organizationSlug);
  const isEnabled = Boolean(organizationSlug) && (options.enabled ?? true);
  const [isLive, setIsLive] = useState(false);

  const query = useQuery({
    queryKey,
    queryFn: () => api.listReports({ param: { organizationSlug } }),
    enabled: isEnabled,
    staleTime: options.staleTime ?? QA_REPORTS_STALE_TIME_MS,
    refetchInterval: (query) => {
      const rows = query.state.data?.reports;
      if (refetchInterval) return refetchInterval(rows);
      const interval = workspaceQaReportsRefetchInterval(rows);
      return interval && (livePollInterval(isLive, query, interval) || LIVE_SCAN_CHECK_MS);
    },
  });
  const scanning = query.data?.reports.filter(isScanning) ?? [];
  const followed = scanning.length === 1 ? scanning[0] : undefined;
  useProjectStatusChanges({
    projectId: followed?.projectId ?? "",
    kind: "scans",
    ids: followed?.report ? [followed.report.id] : [],
    enabled: isEnabled && !refetchInterval && followed !== undefined,
    onChange: () => void queryClient.invalidateQueries({ queryKey }),
    onLive: setIsLive,
  });
  return query;
}

export type QaAttention = {
  errors: number;
  projectsWithErrors: number;
  failedScans: number;
};

function latestCompletedErrorCount(row: WorkspaceQaReportRow): number {
  if (row.report?.status === "succeeded") return row.report.errorCount;
  return row.previousSuccessful?.errorCount ?? 0;
}

/** Errors come from each project's latest successful scan, even if a later scan is running or failed. */
export function summarizeQaAttention(
  rows: WorkspaceQaReportRow[] | undefined,
  projectId?: string,
): QaAttention {
  const attention: QaAttention = { errors: 0, projectsWithErrors: 0, failedScans: 0 };
  for (const row of rows ?? []) {
    if (projectId && row.projectId !== projectId) continue;
    if (row.report?.status === "failed") attention.failedScans += 1;
    const errors = latestCompletedErrorCount(row);
    if (errors > 0) {
      attention.errors += errors;
      attention.projectsWithErrors += 1;
    }
  }
  return attention;
}
