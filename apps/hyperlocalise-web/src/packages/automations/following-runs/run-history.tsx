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
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Alert } from "@/components/ui/alert";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { MarkdownContent } from "@/packages/documents/editing-markdown/markdown-content";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/primitives/cn";
import {
  ListTable,
  RowDetailsButton,
  type GroupedTableColumn,
} from "@/components/ui/grouped-table";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { NoValue } from "@/components/ui/no-value";
import { RowName } from "@/components/ui/row-name";
import { statusSortValue } from "@/components/ui/status-badge";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Text } from "@/components/ui/typography";

import type { AutomationRun } from "./automation-run";
import { runHistoryMessages } from "./run-history.messages";
import { AutomationRunStatusBadge, automationRunStatusKind } from "./run-status-badge";
import {
  humanizeRunSummaryKey,
  isIsoDateTime,
  isMarkdownField,
  isRunSummaryRecord,
  resolveRunHeadline,
  resolveRunReport,
  runHasDetails,
} from "./run-summary";
import { ExactTime } from "@/components/ui/relative-time";

// Agent reports use ## and ### headings; at their editor size they overpower a table row.
const RUN_REPORT_CONTENT_CLASS = cn(
  "px-0 py-0 text-foreground",
  "[&_h1]:mt-4 [&_h1]:mb-1.5 [&_h1]:text-sm [&_h1:first-child]:mt-0",
  "[&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:text-sm [&_h2:first-child]:mt-0",
  "[&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:text-muted-foreground [&_h3:first-child]:mt-0",
);

function formatTriggerSource(intl: IntlShape, triggerSource: string) {
  const triggerMessages = {
    manual: runHistoryMessages.triggerSourceManual,
    scheduled: runHistoryMessages.triggerSourceScheduled,
    github: runHistoryMessages.triggerSourceGithub,
    contentful: runHistoryMessages.triggerSourceContentful,
    google_drive: runHistoryMessages.triggerSourceGoogleDrive,
    source_upload: runHistoryMessages.triggerSourceSourceUpload,
    web_chat: runHistoryMessages.triggerSourceWebChat,
  } as const;

  const message = triggerMessages[triggerSource as keyof typeof triggerMessages];
  return message ? intl.formatMessage(message) : triggerSource;
}

function RunSummaryScalar({ value }: { value: unknown }) {
  const intl = useIntl();

  if (value === null || value === undefined || value === "") {
    return <NoValue />;
  }
  if (typeof value === "boolean") {
    return (
      <FormattedMessage
        {...(value ? runHistoryMessages.runSummaryYes : runHistoryMessages.runSummaryNo)}
      />
    );
  }
  if (typeof value === "number") {
    return <>{intl.formatNumber(value)}</>;
  }
  if (typeof value === "string" && isIsoDateTime(value)) {
    return <ExactTime value={value} />;
  }
  return <>{typeof value === "string" ? value : JSON.stringify(value)}</>;
}

/**
 * Renders any JSON value as labelled rows, nesting for objects and lists of objects. Prose fields
 * render as markdown unless `plainText` is set.
 */
function RunSummaryValue({
  value,
  plainText = false,
}: {
  value: unknown;
  plainText?: boolean;
}): ReactNode {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <NoValue />;
    }
    if (value.every((entry) => !isRunSummaryRecord(entry) && !Array.isArray(entry))) {
      return (
        <Row tagName="span" spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          {value.map((entry, index) => (
            <Badge key={index} variant="outline" weight="regular">
              <RunSummaryScalar value={entry} />
            </Badge>
          ))}
        </Row>
      );
    }
    return (
      <List ordered spacing="1u">
        {value.map((entry, index) => (
          <Box
            tagName="li"
            key={index}
            borderRadius="medium"
            border="standard"
            paddingX="1.5u"
            paddingY="1u"
          >
            <RunSummaryValue value={entry} plainText={plainText} />
          </Box>
        ))}
      </List>
    );
  }

  if (isRunSummaryRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      return <NoValue />;
    }
    return (
      <dl className="flex flex-col gap-2">
        {entries.map(([key, entry]) => {
          const nested =
            isRunSummaryRecord(entry) || (Array.isArray(entry) && entry.some(isRunSummaryRecord));
          const label = humanizeRunSummaryKey(key);

          if (!plainText && isMarkdownField(key, entry)) {
            return (
              <Rows key={key} spacing="1u" minWidth="0">
                <dt className="text-xs leading-5 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 text-sm break-words whitespace-normal text-foreground">
                  <MarkdownContent
                    value={entry.trim()}
                    contentClassName={RUN_REPORT_CONTENT_CLASS}
                    ariaLabel={label}
                  />
                </dd>
              </Rows>
            );
          }

          return (
            <div
              key={key}
              className={cn(
                "min-w-0",
                nested ? "flex flex-col gap-1.5" : "grid grid-cols-[10rem_minmax(0,1fr)] gap-3",
              )}
            >
              <dt className="text-xs leading-5 text-muted-foreground">{label}</dt>
              <dd
                className={cn(
                  "min-w-0 text-sm leading-5 break-words whitespace-pre-wrap text-foreground",
                  nested && "border-s border-border ps-3",
                )}
              >
                <RunSummaryValue value={entry} plainText={plainText} />
              </dd>
            </div>
          );
        })}
      </dl>
    );
  }

  return <RunSummaryScalar value={value} />;
}

function RawJsonBlock({ value }: { value: unknown }) {
  const intl = useIntl();
  const json = JSON.stringify(value, null, 2);

  return (
    <Box position="relative">
      <pre
        tabIndex={0}
        role="region"
        aria-label={intl.formatMessage(runHistoryMessages.runSummaryJson)}
        className="max-h-96 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-xs leading-5 text-foreground"
      >
        {json}
      </pre>
      <div className="absolute end-2 top-2">
        <CopyButton
          value={json}
          label={intl.formatMessage(runHistoryMessages.runSummaryCopyJson)}
          variant="quiet"
          size="icon-xs"
        />
      </div>
    </Box>
  );
}

export function RunDetails({ run }: { run: AutomationRun }) {
  const intl = useIntl();
  const [showRaw, setShowRaw] = useState(false);
  const hasError = Object.keys(run.error ?? {}).length > 0;
  const report = resolveRunReport(run.outputSummary);
  // The report is shown rendered above the fields, so the field list leaves it out.
  const remainingSummary = report
    ? Object.fromEntries(Object.entries(run.outputSummary).filter(([key]) => key !== report.key))
    : run.outputSummary;
  const hasRemainingSummary = Object.keys(remainingSummary).length > 0;

  return (
    <Box display="flex" flexDirection="column" spacing="2u" minWidth="0">
      {showRaw ? (
        <RawJsonBlock
          value={
            hasError ? { error: run.error, outputSummary: run.outputSummary } : run.outputSummary
          }
        />
      ) : (
        <>
          {hasError ? (
            <Alert announce="static" intent="destructive" size="compact">
              {/* Error text can hold literal * and _, so it is never read as markdown. */}
              <RunSummaryValue value={run.error} plainText />
            </Alert>
          ) : null}
          {report ? (
            <MarkdownContent
              value={report.markdown}
              contentClassName={RUN_REPORT_CONTENT_CLASS}
              ariaLabel={intl.formatMessage(runHistoryMessages.runSummaryReportAria)}
            />
          ) : null}
          {hasRemainingSummary ? <RunSummaryValue value={remainingSummary} /> : null}
        </>
      )}
      <Button
        type="button"
        variant="quiet"
        size="xs"
        width="content"
        aria-pressed={showRaw}
        onClick={() => setShowRaw((current) => !current)}
      >
        <FormattedMessage
          {...(showRaw
            ? runHistoryMessages.runSummaryHideJson
            : runHistoryMessages.runSummaryShowJson)}
        />
      </Button>
    </Box>
  );
}

export function RunHistoryTable({
  runs,
  openRunId,
}: {
  runs: AutomationRun[];
  /** The run whose details start open. */
  openRunId?: string;
}) {
  const intl = useIntl();
  const table = useTableLayout("automation-runs");
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(
    () => new Set(openRunId ? [openRunId] : []),
  );
  const toggle = (run: AutomationRun) => {
    if (!runHasDetails(run)) return;
    setOpenIds((current) => {
      const next = new Set(current);
      if (!next.delete(run.id)) next.add(run.id);
      return next;
    });
  };

  if (runs.length === 0) {
    return (
      <Box borderRadius="panel" border="standard" background="muted" paddingX="2u" paddingY="5u">
        <Text size="small" tone="subtle">
          <FormattedMessage {...runHistoryMessages.noRunsYet} />
        </Text>
      </Box>
    );
  }

  const columns: GroupedTableColumn<AutomationRun>[] = [
    {
      id: "summary",
      label: intl.formatMessage(runHistoryMessages.historySummary),
      primary: true,
      sortValue: resolveRunHeadline,
      cell: (run) => {
        const headline = resolveRunHeadline(run);
        const expandable = runHasDetails(run);
        return (
          <RowName
            leading={
              runs.some(runHasDetails) ? (
                <RowDetailsButton
                  open={openIds.has(run.id)}
                  label={
                    headline
                      ? intl.formatMessage(runHistoryMessages.historyDetailsOfRun, {
                          summary: headline,
                        })
                      : intl.formatMessage(runHistoryMessages.historyDetails)
                  }
                  onToggle={expandable ? () => toggle(run) : undefined}
                />
              ) : undefined
            }
            name={
              headline ??
              (expandable ? (
                <FormattedMessage {...runHistoryMessages.runSummaryNoHeadline} />
              ) : (
                <NoValue />
              ))
            }
            fullName={headline ?? undefined}
          />
        );
      },
    },
    {
      id: "status",
      label: intl.formatMessage(runHistoryMessages.historyStatus),
      kind: "status",
      width: "compact",
      sortValue: ({ status }) => statusSortValue(automationRunStatusKind(status)),
      cell: ({ status }) => <AutomationRunStatusBadge status={status} />,
    },
    {
      id: "trigger",
      label: intl.formatMessage(runHistoryMessages.historyTrigger),
      kind: "choice",
      width: "compact",
      sortValue: ({ triggerSource }) => formatTriggerSource(intl, triggerSource),
      cell: ({ triggerSource }) => formatTriggerSource(intl, triggerSource),
    },
    {
      id: "completed",
      label: intl.formatMessage(runHistoryMessages.historyCompleted),
      kind: "date",
      width: "medium",
      sortValue: ({ completedAt }) => completedAt && Date.parse(completedAt),
      cell: ({ completedAt }) => completedAt && <ExactTime value={completedAt} />,
    },
  ];

  return (
    <Rows spacing="1u">
      <ListToolbar controls={<TableColumnsMenu columns={columns} table={table} />} />
      <ListTable
        ariaLabel={intl.formatMessage(runHistoryMessages.historyTable)}
        columns={columns}
        table={table}
        things="runs"
        rows={runs}
        getRowId={({ id }) => id}
        onRowClick={toggle}
        details={{
          isOpen: ({ id }) => openIds.has(id),
          render: (run) => (runHasDetails(run) ? <RunDetails run={run} /> : null),
        }}
      />
    </Rows>
  );
}
