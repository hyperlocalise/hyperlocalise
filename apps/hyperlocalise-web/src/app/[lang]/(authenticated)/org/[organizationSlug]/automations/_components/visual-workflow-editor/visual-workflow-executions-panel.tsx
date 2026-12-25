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

import { useDoneMark } from "@/components/ui/done-mark";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { WorkflowRunDetails } from "./workflow-run-details";

import { AutomationRunStatusBadge } from "@/packages/automations/following-runs/run-status-badge";
import type { VisualWorkflowsApi } from "../visual-workflows-api";
import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";
import { editingWorkflowsMessages } from "@/packages/workflows/editing-workflows/editing-workflows.messages";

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
  /** Copies a run's recorded values into the steps' test data, and says for how many steps. */
  onUseRunAsTestData?: (
    nodeRuns: NonNullable<
      Awaited<ReturnType<VisualWorkflowsApi["getVisualWorkflowRun"]>>["nodeRuns"]
    >,
  ) => number;
}) {
  const intl = useIntl();
  const copied = useDoneMark();
  const copyFailure = useFailureNotice();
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

  function copyToTestData(nodeRuns: Parameters<NonNullable<typeof onUseRunAsTestData>>[0]) {
    copyFailure.clear();
    const count = onUseRunAsTestData?.(nodeRuns) ?? 0;
    if (count > 0) {
      copied.show(intl.formatMessage(messages.runCopiedToTestData, { count }));
    } else {
      copyFailure.show(
        intl.formatMessage(messages.runNotCopiedToTestData),
        intl.formatMessage(messages.runNotCopiedToTestDataReason),
      );
    }
  }

  return (
    <Box display="flex" minHeight="0" flexSize="grow" collapseBelow="small">
      <div className="flex shrink-0 flex-col border-border max-sm:max-h-2/5 max-sm:border-b sm:w-[320px] sm:border-e">
        <Box border="bottom" paddingX="2u" paddingY="1.5u">
          <Title tagName="h2" typographyRole="group-title">
            <FormattedMessage {...editingWorkflowsMessages.executionsTab} />
          </Title>
        </Box>
        <ScrollArea overscroll="contain" height="fill">
          <Box>
            {runsQuery.isLoading ? (
              <Box tagName="p" paddingX="2u" paddingY="1.5u" textSize="small" textTone="subtle">
                <FormattedMessage {...messages.executionsLoading} />
              </Box>
            ) : runsQuery.isError && !runsQuery.data ? (
              <Box paddingX="2u" paddingY="0.5u">
                <LoadError
                  size="compact"
                  frame="none"
                  title={<FormattedMessage {...messages.executionsLoadFailed} />}
                  onRetry={() => void runsQuery.refetch()}
                />
              </Box>
            ) : runs.length === 0 ? (
              <Box tagName="p" paddingX="2u" paddingY="1.5u" textSize="small" textTone="subtle">
                <FormattedMessage {...messages.executionsEmpty} />
              </Box>
            ) : (
              <Rows tagName="ul" role="list" spacing="0" dividers>
                {runs.map((run) => (
                  <Box tagName="li" key={run.id}>
                    <Button
                      type="button"
                      variant={selectedRunId === run.id ? "secondary" : "ghost"}
                      width="full"
                      align="start"
                      size="lg"
                      height="content"
                      shape="square"
                      onClick={() => onSelectRun(run.id)}
                    >
                      <Box display="flex" width="full" flexDirection="column" spacing="0.5u">
                        <Row spacing="1u" alignX="spaceBetween" alignY="center">
                          <Text tagName="span" size="xsmall" tone="subtle">
                            {intl.formatDate(new Date(run.createdAt), {
                              month: "short",
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </Text>
                          <AutomationRunStatusBadge status={run.status} />
                        </Row>
                        <Text tagName="span" size="small">
                          {run.triggerSource}
                        </Text>
                      </Box>
                    </Button>
                  </Box>
                ))}
              </Rows>
            )}
          </Box>
        </ScrollArea>
      </div>
      <ScrollArea overscroll="contain" height="fill">
        <Box padding="2u">
          {!selectedRunId ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.executionsSelectRun} />
            </Text>
          ) : selectedRunQuery.isLoading ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.executionsLoading} />
            </Text>
          ) : selectedRunQuery.data ? (
            <Rows spacing="2u">
              <WorkflowRunDetails
                run={selectedRunQuery.data}
                organizationSlug={organizationSlug}
                onRefresh={() => {
                  void selectedRunQuery.refetch();
                  void runsQuery.refetch();
                }}
              />
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                <AutomationRunStatusBadge status={selectedRunQuery.data.status} />
                <Text tagName="span" size="small" tone="subtle">
                  {selectedRunQuery.data.triggerSource} ·{" "}
                  {selectedRunQuery.data.mode ?? intl.formatMessage(messages.runModeLive)} · v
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
                </Text>
                {onUseRunAsTestData && (selectedRunQuery.data.nodeRuns ?? []).length > 0 ? (
                  <Box
                    display="flex"
                    flexSize="grow"
                    flexWrap="wrap"
                    alignY="center"
                    alignX="end"
                    spacing="1u"
                  >
                    {copied.markAt()}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => copyToTestData(selectedRunQuery.data.nodeRuns ?? [])}
                    >
                      <FormattedMessage {...messages.useRunAsTestData} />
                    </Button>
                  </Box>
                ) : null}
              </Row>
              {copyFailure.notice}
              {(selectedRunQuery.data.nodeRuns ?? []).length > 0 ? (
                <Box overflow="hidden" borderRadius="medium" border="standard">
                  <table className="w-full text-sm">
                    <thead className="bg-muted-faint text-start text-xs text-muted-foreground">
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
                              <Tooltip>
                                <TooltipTrigger
                                  render={<span className="ms-1.5 inline-flex text-warning" />}
                                >
                                  <BroadcastIcon weight="bold" className="size-3" />
                                  <VisuallyHidden>
                                    {intl.formatMessage(messages.executionRanForReal)}
                                  </VisuallyHidden>
                                </TooltipTrigger>
                                <TooltipContent>
                                  {intl.formatMessage(messages.executionRanForReal)}
                                </TooltipContent>
                              </Tooltip>
                            ) : null}
                          </td>
                          <td className="px-3 py-2">
                            <AutomationRunStatusBadge status={nodeRun.status} />
                            <details className="mt-2">
                              <summary>
                                {nodeRun.nodeId} · {nodeRun.iteration ?? -1} ·{" "}
                                {nodeRun.attempt ?? 1}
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
                </Box>
              ) : (
                <Text size="small" tone="subtle">
                  <FormattedMessage {...messages.executionsNoNodeRuns} />
                </Text>
              )}
              {(selectedRunQuery.data.childRuns ?? []).length > 0 ? (
                <Box
                  display="flex"
                  flexDirection="column"
                  spacing="1u"
                  borderRadius="medium"
                  border="standard"
                  padding="1.5u"
                >
                  <Title tagName="h3" typographyRole="group-title">
                    <FormattedMessage {...messages.executionChildRuns} />
                  </Title>
                  {(selectedRunQuery.data.childRuns ?? []).map((childRun) => (
                    <details key={childRun.id} className="rounded-md border border-border p-3">
                      <summary className="flex cursor-pointer items-center gap-2 text-sm">
                        <AutomationRunStatusBadge status={childRun.status} />
                        <Text tagName="span" font="mono" size="xsmall">
                          {childRun.parentNodeId}
                        </Text>
                        <Text tagName="span" tone="subtle" size="inherit">
                          v{childRun.definitionVersion} · {childRun.id}
                        </Text>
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
                </Box>
              ) : null}
              {selectedRunQuery.data.error ? (
                <pre className="overflow-x-auto rounded-lg border border-destructive-border bg-destructive-muted p-3 text-xs text-destructive">
                  {JSON.stringify(selectedRunQuery.data.error, null, 2)}
                </pre>
              ) : null}
            </Rows>
          ) : (
            <LoadError
              title={<FormattedMessage {...messages.executionLoadFailed} />}
              onRetry={() => void selectedRunQuery.refetch()}
            />
          )}
        </Box>
      </ScrollArea>
    </Box>
  );
}
