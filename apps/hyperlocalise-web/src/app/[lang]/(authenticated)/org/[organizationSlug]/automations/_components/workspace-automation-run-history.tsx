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
import { Alert } from "@/components/ui/alert";
import { useState, type ReactNode } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { MarkdownContent } from "@/packages/editing-markdown/markdown-content";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import type {
  WorkspaceAutomationRunRecord,
  WorkspaceAutomationRunStatus,
} from "@/lib/agents/workspace-automation-types";
import { cn } from "@/lib/primitives/cn";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { workspaceAutomationFormMessages } from "./workspace-automation-form.messages";
import {
  humanizeRunSummaryKey,
  isIsoDateTime,
  isMarkdownField,
  isRunSummaryRecord,
  resolveRunHeadline,
  resolveRunReport,
  runHasDetails,
} from "./workspace-automation-run-summary";

const EMPTY_CELL = "—";
// Agent reports use ## and ### headings; at their editor size they overpower a table row.
const RUN_REPORT_CONTENT_CLASS = cn(
  "px-0 py-0 text-foreground",
  "[&_h1]:mt-4 [&_h1]:mb-1.5 [&_h1]:text-sm [&_h1:first-child]:mt-0",
  "[&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:text-sm [&_h2:first-child]:mt-0",
  "[&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:text-muted-foreground [&_h3:first-child]:mt-0",
);
const ROW_GRID =
  "grid grid-cols-[1.25rem_minmax(0,0.7fr)_minmax(0,0.8fr)_minmax(0,2fr)_minmax(0,1fr)] items-center gap-4";

const RUN_STATUS_BADGE_VARIANTS: Record<
  WorkspaceAutomationRunStatus,
  React.ComponentProps<typeof Badge>["variant"]
> = {
  queued: "warning",
  // Drawn in the info tone below: the badge has no variant for it.
  running: "outline",
  succeeded: "success",
  failed: "destructive",
  cancelled: "outline",
  skipped: "warning",
};

function formatRunStatus(intl: IntlShape, status: string) {
  const statusMessages = {
    queued: workspaceAutomationFormMessages.runStatusQueued,
    running: workspaceAutomationFormMessages.runStatusRunning,
    succeeded: workspaceAutomationFormMessages.runStatusSucceeded,
    failed: workspaceAutomationFormMessages.runStatusFailed,
    cancelled: workspaceAutomationFormMessages.runStatusCancelled,
    skipped: workspaceAutomationFormMessages.runStatusSkipped,
  } as const;

  const message = statusMessages[status as keyof typeof statusMessages];
  return message ? intl.formatMessage(message) : status;
}

function formatTriggerSource(intl: IntlShape, triggerSource: string) {
  const triggerMessages = {
    manual: workspaceAutomationFormMessages.triggerSourceManual,
    scheduled: workspaceAutomationFormMessages.triggerSourceScheduled,
    github: workspaceAutomationFormMessages.triggerSourceGithub,
    contentful: workspaceAutomationFormMessages.triggerSourceContentful,
    source_upload: workspaceAutomationFormMessages.triggerSourceSourceUpload,
    web_chat: workspaceAutomationFormMessages.triggerSourceWebChat,
  } as const;

  const message = triggerMessages[triggerSource as keyof typeof triggerMessages];
  return message ? intl.formatMessage(message) : triggerSource;
}

function RunSummaryScalar({ value }: { value: unknown }) {
  const intl = useIntl();

  if (value === null || value === undefined || value === "") {
    return (
      <Text tagName="span" tone="subtle" size="inherit">
        {EMPTY_CELL}
      </Text>
    );
  }
  if (typeof value === "boolean") {
    return (
      <FormattedMessage
        {...(value
          ? workspaceAutomationFormMessages.runSummaryYes
          : workspaceAutomationFormMessages.runSummaryNo)}
      />
    );
  }
  if (typeof value === "number") {
    return <>{intl.formatNumber(value)}</>;
  }
  if (typeof value === "string" && isIsoDateTime(value)) {
    return <>{intl.formatDate(value, { dateStyle: "medium", timeStyle: "short" })}</>;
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
      return (
        <Text tagName="span" tone="subtle" size="inherit">
          {EMPTY_CELL}
        </Text>
      );
    }
    if (value.every((entry) => !isRunSummaryRecord(entry) && !Array.isArray(entry))) {
      return (
        <Row tagName="span" spacing="0.75u" wrap="wrap" constrainChildren={false} width="auto">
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
      return (
        <Text tagName="span" tone="subtle" size="inherit">
          {EMPTY_CELL}
        </Text>
      );
    }
    return (
      <dl className="flex flex-col gap-2">
        {entries.map(([key, entry]) => {
          const nested =
            isRunSummaryRecord(entry) || (Array.isArray(entry) && entry.some(isRunSummaryRecord));
          const label = humanizeRunSummaryKey(key);

          if (!plainText && isMarkdownField(key, entry)) {
            return (
              <Rows key={key} spacing="0.75u" minWidth="0">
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
        aria-label={intl.formatMessage(workspaceAutomationFormMessages.runSummaryJson)}
        className="max-h-96 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-xs leading-5 text-foreground"
      >
        {json}
      </pre>
      <div className="absolute end-2 top-2">
        <CopyButton
          value={json}
          label={intl.formatMessage(workspaceAutomationFormMessages.runSummaryCopyJson)}
          variant="quiet"
          size="icon-xs"
        />
      </div>
    </Box>
  );
}

export function RunDetails({ run }: { run: WorkspaceAutomationRunRecord }) {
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
    <div className="flex flex-col gap-4 border-t border-border bg-background/40 px-4 py-4 ps-13">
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
              ariaLabel={intl.formatMessage(workspaceAutomationFormMessages.runSummaryReportAria)}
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
            ? workspaceAutomationFormMessages.runSummaryHideJson
            : workspaceAutomationFormMessages.runSummaryShowJson)}
        />
      </Button>
    </div>
  );
}

function RunRow({ run }: { run: WorkspaceAutomationRunRecord }) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const expandable = runHasDetails(run);
  const headline = resolveRunHeadline(run);

  const cells = (
    <>
      <CaretRightIcon
        className={cn(
          "size-3.5 text-muted-foreground transition-transform",
          open && "rotate-90",
          !expandable && "invisible",
        )}
      />
      <Badge
        variant={RUN_STATUS_BADGE_VARIANTS[run.status] ?? "outline"}
        intent={run.status === "running" ? "info" : undefined}
        appearance={run.status === "running" ? "muted" : undefined}
      >
        {formatRunStatus(intl, run.status)}
      </Badge>
      <Text tagName="span" size="inherit">
        {formatTriggerSource(intl, run.triggerSource)}
      </Text>
      <Tooltip whenTruncated disabled={!headline}>
        <TooltipTrigger render={<Text tagName="span" lineClamp={1} tone="subtle" size="inherit" />}>
          {headline ??
            (expandable
              ? intl.formatMessage(workspaceAutomationFormMessages.runSummaryNoHeadline)
              : EMPTY_CELL)}
        </TooltipTrigger>
        <TooltipContent>{headline}</TooltipContent>
      </Tooltip>
      <Text tagName="span" tone="subtle" size="inherit">
        {run.completedAt
          ? intl.formatDate(run.completedAt, { dateStyle: "medium", timeStyle: "short" })
          : EMPTY_CELL}
      </Text>
    </>
  );

  return (
    <div className="border-b border-border last:border-b-0">
      {expandable ? (
        <button
          type="button"
          aria-expanded={open}
          className={cn(
            ROW_GRID,
            "w-full px-4 py-4 text-start text-sm outline-none hover:bg-accent-muted focus-visible:bg-accent-muted",
          )}
          onClick={() => setOpen((current) => !current)}
        >
          {cells}
        </button>
      ) : (
        <div className={cn(ROW_GRID, "px-4 py-4 text-sm")}>{cells}</div>
      )}
      {open ? <RunDetails run={run} /> : null}
    </div>
  );
}

export function RunHistoryTable({ runs }: { runs: WorkspaceAutomationRunRecord[] }) {
  if (runs.length === 0) {
    return (
      <Box borderRadius="panel" border="standard" background="muted" paddingX="2u" paddingY="5u">
        <Text size="small" tone="subtle">
          <FormattedMessage {...workspaceAutomationFormMessages.noRunsYet} />
        </Text>
      </Box>
    );
  }

  return (
    // Narrow screens scroll sideways: the columns need room to stay apart.
    <Box overflow="scrollX" borderRadius="panel" border="standard" background="muted">
      <div className="min-w-140">
        <div
          className={cn(
            ROW_GRID,
            "border-b border-border px-4 py-3 text-xs font-medium text-muted-foreground",
          )}
        >
          <Text tagName="span" size="inherit" />
          <Text tagName="span" size="inherit">
            <FormattedMessage {...workspaceAutomationFormMessages.historyStatus} />
          </Text>
          <Text tagName="span" size="inherit">
            <FormattedMessage {...workspaceAutomationFormMessages.historyTrigger} />
          </Text>
          <Text tagName="span" size="inherit">
            <FormattedMessage {...workspaceAutomationFormMessages.historySummary} />
          </Text>
          <Text tagName="span" size="inherit">
            <FormattedMessage {...workspaceAutomationFormMessages.historyCompleted} />
          </Text>
        </div>
        {runs.map((run) => (
          <RunRow key={run.id} run={run} />
        ))}
      </div>
    </Box>
  );
}
