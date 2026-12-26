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
import type { ComponentProps } from "react";

import { WorkflowRuns } from "@/packages/workflows/following-workflow-runs/workflow-runs";

import type { VisualWorkflowsApi } from "../visual-workflows-api";

/** Loads a workflow's runs and keeps them fresh while one is still going. */
export function VisualWorkflowExecutionsPanel({
  organizationSlug,
  visualWorkflowId,
  visualWorkflowsApi,
  selectedRunId,
  onSelectRun,
  onUseRunAsTestData,
}: {
  organizationSlug: string;
  visualWorkflowId: string;
  visualWorkflowsApi: VisualWorkflowsApi;
} & Pick<
  ComponentProps<typeof WorkflowRuns>,
  "selectedRunId" | "onSelectRun" | "onUseRunAsTestData"
>) {
  const runsQuery = useQuery({
    queryKey: ["visual-workflow-runs", organizationSlug, visualWorkflowId],
    queryFn: () => visualWorkflowsApi.listVisualWorkflowRuns(organizationSlug, visualWorkflowId),
    refetchInterval: (query) => {
      const runs = query.state.data ?? [];
      const hasActive = runs.some((run) => run.status === "queued" || run.status === "running");
      return hasActive ? 2000 : 15_000;
    },
  });

  const selectedRunQuery = useQuery({
    queryKey: ["visual-workflow-run", organizationSlug, visualWorkflowId, selectedRunId],
    queryFn: () =>
      visualWorkflowsApi.getVisualWorkflowRun(organizationSlug, visualWorkflowId, selectedRunId!),
    enabled: Boolean(selectedRunId),
    refetchInterval: (query) => {
      const run = query.state.data;
      if (!run) {
        return false;
      }
      return run.status === "queued" || run.status === "running" ? 1500 : false;
    },
  });

  async function act(action: "cancel" | "retry") {
    const run = selectedRunQuery.data;
    if (!run) return;
    const response = await fetch(
      `/api/orgs/${encodeURIComponent(organizationSlug)}/visual-workflows/${encodeURIComponent(run.visualWorkflowId)}/runs/${encodeURIComponent(run.id)}/${action}`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "retry" ? { acknowledgePossibleDuplication: true } : {}),
      },
    );
    if (!response.ok) throw new Error("run_action_failed");
    void selectedRunQuery.refetch();
    void runsQuery.refetch();
  }

  return (
    <WorkflowRuns
      runs={runsQuery.data}
      loadFailed={runsQuery.isError}
      onRetryLoad={() => void runsQuery.refetch()}
      selectedRunId={selectedRunId}
      onSelectRun={onSelectRun}
      selectedRun={selectedRunQuery.data}
      selectedRunFailed={selectedRunQuery.isError}
      onRetryLoadRun={() => void selectedRunQuery.refetch()}
      onAct={act}
      onUseRunAsTestData={onUseRunAsTestData}
    />
  );
}
