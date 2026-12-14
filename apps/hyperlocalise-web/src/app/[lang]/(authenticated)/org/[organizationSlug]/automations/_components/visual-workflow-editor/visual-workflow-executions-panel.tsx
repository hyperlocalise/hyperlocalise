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
import { BroadcastIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WorkflowRunDetails } from "./workflow-run-details";

import type { VisualWorkflowsApi } from "../visual-workflows-api";
import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";

function runStatusVariant(status: string) {
  switch (status) {
    case "succeeded":
      return "default" as const;
    case "failed":
      return "destructive" as const;
    case "running":
    case "queued":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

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
  selectedRunId: string | null;
  onSelectRun: (runId: string | null) => void;
  /** Copies a run's recorded values into the steps' test data. */
  onUseRunAsTestData?: (
    nodeRuns: NonNullable<
      Awaited<ReturnType<VisualWorkflowsApi["getVisualWorkflowRun"]>>["nodeRuns"]
    >,
  ) => void;
}) {
  const intl = useIntl();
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

  const runs = runsQuery.data ?? [];

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-[320px] shrink-0 flex-col border-r border-border">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-medium">
            <FormattedMessage {...messages.executionsTab} />
          </h2>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {runsQuery.isLoading ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">
              <FormattedMessage {...messages.executionsLoading} />
            </p>
          ) : runs.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">
              <FormattedMessage {...messages.executionsEmpty} />
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {runs.map((run) => (
                <li key={run.id}>
                  <Button
                    type="button"
                    variant={selectedRunId === run.id ? "secondary" : "ghost"}
                    className="h-auto w-full justify-start rounded-none px-4 py-3 text-left"
                    onClick={() => onSelectRun(run.id)}
                  >
                    <div className="flex w-full flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">
                          {intl.formatDate(new Date(run.createdAt), {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </span>
                        <Badge variant={runStatusVariant(run.status)} className="rounded-full">
                          {run.status}
                        </Badge>
                      </div>
                      <span className="text-sm">{run.triggerSource}</span>
                    </div>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {!selectedRunId ? (
          <p className="text-sm text-muted-foreground">
            <FormattedMessage {...messages.executionsSelectRun} />
          </p>
        ) : selectedRunQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">
            <FormattedMessage {...messages.executionsLoading} />
          </p>
        ) : selectedRunQuery.data ? (
          <div className="flex flex-col gap-4">
            <WorkflowRunDetails
              run={selectedRunQuery.data}
              organizationSlug={organizationSlug}
              onRefresh={() => {
                void selectedRunQuery.refetch();
                void runsQuery.refetch();
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={runStatusVariant(selectedRunQuery.data.status)}>
                {selectedRunQuery.data.status}
              </Badge>
              <span className="text-sm text-muted-foreground">
                {selectedRunQuery.data.triggerSource} · {selectedRunQuery.data.mode ?? "live"} · v
                {selectedRunQuery.data.definitionVersion}
                {selectedRunQuery.data.realNodeIds?.length ? (
                  <>
                    {" · "}
                    <FormattedMessage
                      {...messages.executionRealStepCount}
                      values={{ count: selectedRunQuery.data.realNodeIds.length }}
                    />
                  </>
                ) : null}
              </span>
              {onUseRunAsTestData && (selectedRunQuery.data.nodeRuns ?? []).length > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ms-auto"
                  onClick={() => onUseRunAsTestData(selectedRunQuery.data.nodeRuns ?? [])}
                >
                  <FormattedMessage {...messages.useRunAsTestData} />
                </Button>
              ) : null}
            </div>
            {(selectedRunQuery.data.nodeRuns ?? []).length > 0 ? (
              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">
                        <FormattedMessage {...messages.executionNodeColumn} />
                      </th>
                      <th className="px-3 py-2 font-medium">
                        <FormattedMessage {...messages.executionStatusColumn} />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedRunQuery.data.nodeRuns ?? []).map((nodeRun) => (
                      <tr key={nodeRun.id} className="border-t border-border">
                        <td className="px-3 py-2 font-mono text-xs">
                          {nodeRun.nodeId}
                          {selectedRunQuery.data.realNodeIds?.includes(nodeRun.nodeId) ? (
                            <span
                              className="ms-1.5 inline-flex text-warning"
                              title={intl.formatMessage(messages.executionRanForReal)}
                            >
                              <BroadcastIcon weight="bold" className="size-3" />
                              <span className="sr-only">
                                {intl.formatMessage(messages.executionRanForReal)}
                              </span>
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={runStatusVariant(nodeRun.status)}
                            className="rounded-full"
                          >
                            {nodeRun.status}
                          </Badge>
                          <details className="mt-2">
                            <summary>
                              {nodeRun.nodeId} · {nodeRun.iteration ?? -1} · {nodeRun.attempt ?? 1}
                            </summary>
                            <pre className="max-h-80 overflow-auto p-2 text-xs">
                              {JSON.stringify(
                                {
                                  inputs: nodeRun.inputSnapshot,
                                  outputs: nodeRun.outputSnapshot,
                                  error: nodeRun.error,
                                  startedAt: nodeRun.startedAt,
                                  finishedAt: nodeRun.finishedAt,
                                  durationMs:
                                    nodeRun.startedAt && nodeRun.finishedAt
                                      ? Date.parse(nodeRun.finishedAt) -
                                        Date.parse(nodeRun.startedAt)
                                      : null,
                                },
                                null,
                                2,
                              )}
                            </pre>
                          </details>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                <FormattedMessage {...messages.executionsNoNodeRuns} />
              </p>
            )}
            {(selectedRunQuery.data.childRuns ?? []).length > 0 ? (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <h3 className="text-sm font-medium">
                  <FormattedMessage {...messages.executionChildRuns} />
                </h3>
                {(selectedRunQuery.data.childRuns ?? []).map((childRun) => (
                  <details key={childRun.id} className="rounded-md border border-border p-3">
                    <summary className="flex cursor-pointer items-center gap-2 text-sm">
                      <Badge variant={runStatusVariant(childRun.status)}>{childRun.status}</Badge>
                      <span className="font-mono text-xs">{childRun.parentNodeId}</span>
                      <span className="text-muted-foreground">
                        v{childRun.definitionVersion} · {childRun.id}
                      </span>
                    </summary>
                    <pre className="mt-2 max-h-80 overflow-auto text-xs">
                      {JSON.stringify(
                        {
                          traceId: childRun.traceId,
                          workflowId: childRun.visualWorkflowId,
                          nodeRuns: childRun.nodeRuns,
                          outputSummary: childRun.outputSummary,
                          error: childRun.error,
                          childRuns: childRun.childRuns,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                ))}
              </div>
            ) : null}
            {selectedRunQuery.data.error ? (
              <pre className="overflow-x-auto rounded-lg border border-destructive-border bg-destructive-muted p-3 text-xs text-destructive">
                {JSON.stringify(selectedRunQuery.data.error, null, 2)}
              </pre>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
