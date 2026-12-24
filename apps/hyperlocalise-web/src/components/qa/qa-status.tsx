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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useEffect, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import type { ProjectQaReport } from "@/lib/qa/qa-report-client";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { RelativeTime } from "@/components/ui/relative-time";
import { qaMessages as m } from "./qa.messages";
import { StopCircleIcon, WarningCircleIcon, WarningIcon } from "@phosphor-icons/react";

type RunStatusReport = Pick<
  ProjectQaReport,
  | "id"
  | "status"
  | "trigger"
  | "createdAt"
  | "updatedAt"
  | "startedAt"
  | "completedAt"
  | "segmentCount"
  | "errorCount"
  | "warningCount"
  | "errorCode"
  | "summary"
>;

/**
 * A running scan reports progress after every page. Past this long without any, it is probably
 * stuck: the page offers to stop it before the server gives up on it after 30 minutes.
 */
export const QA_SCAN_STALL_MS = 10 * 60 * 1000;
const NOW_TICK_MS = 30 * 1000;
const CANCELLED_CODE = "qa_scan_cancelled";

function useNow(tickMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), tickMs);
    return () => clearInterval(timer);
  }, [tickMs]);
  return now;
}

function failureMessage(code: string | null) {
  switch (code) {
    case CANCELLED_CODE:
      return m.failureCancelled;
    case "qa_scan_enqueue_failed":
      return m.failureQueue;
    case "qa_scan_stale":
      return m.failureStale;
    case "qa_scan_processing_failed":
      return m.failureProcessing;
    case "qa_scan_finalization_failed":
      return m.failureFinalization;
    default:
      return m.failureUnknown;
  }
}

function QaFailureStatus({
  report,
  lastSuccessfulAt,
  lastSuccessfulAction,
  onRetry,
  isRetrying,
  compact,
}: {
  report: RunStatusReport;
  lastSuccessfulAt?: string | null;
  lastSuccessfulAction?: ReactNode;
  onRetry?: () => void;
  isRetrying?: boolean;
  compact?: boolean;
}) {
  const intl = useIntl();
  const reason = intl.formatMessage(failureMessage(report.errorCode));
  const stopped = report.errorCode === CANCELLED_CODE;
  if (compact) {
    return (
      <Row
        spacing="1u"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        textSize="small"
        width="auto"
      >
        <Badge variant={stopped ? "secondary" : "destructive"}>
          {intl.formatMessage(stopped ? m.scanStoppedBadge : m.scanFailed)}
        </Badge>
        <Text tagName="span" wrapStyle="pretty" tone="subtle" size="inherit">
          {reason}
        </Text>
      </Row>
    );
  }
  const attemptedAt = report.startedAt ?? report.createdAt;
  return (
    <section
      role={stopped ? "status" : "alert"}
      className={
        stopped
          ? "flex flex-col gap-4 rounded-lg border border-border bg-muted-faint p-4 sm:p-5"
          : "flex flex-col gap-4 rounded-lg border border-destructive-border bg-destructive-muted p-4 sm:p-5"
      }
    >
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <div className="flex max-w-prose flex-col gap-1">
          <h2
            className={
              stopped
                ? "text-balance text-base font-semibold"
                : "text-balance text-base font-semibold text-destructive"
            }
          >
            {stopped ? null : (
              <WarningCircleIcon aria-hidden weight="fill" className="me-1.5 inline size-5" />
            )}
            {intl.formatMessage(stopped ? m.scanStopped : m.scanFailed)}
          </h2>
          <Text wrapStyle="pretty" size="small">
            {reason}
          </Text>
          <Text wrapStyle="pretty" size="small" tone="subtle">
            {intl.formatMessage(m.failedNoResults)}
          </Text>
        </div>
        {onRetry ? (
          <Button variant="outline" size="sm" disabled={isRetrying} onClick={onRetry}>
            {intl.formatMessage(stopped ? m.runScanAgain : m.retryScan)}
          </Button>
        ) : null}
      </Row>
      {lastSuccessfulAt || lastSuccessfulAction ? (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          {lastSuccessfulAt ? (
            <Text wrapStyle="pretty" size="small">
              {intl.formatMessage(m.lastCompleted, {
                date: intl.formatDate(lastSuccessfulAt, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
              })}
            </Text>
          ) : null}
          {lastSuccessfulAction}
        </Row>
      ) : null}
      <DescriptionList>
        <DescriptionItem label={intl.formatMessage(m.attemptedAt)} numeric>
          {intl.formatDate(attemptedAt, { dateStyle: "medium", timeStyle: "short" })}
        </DescriptionItem>
        <DescriptionItem label={intl.formatMessage(m.trigger)}>
          {intl.formatMessage(
            report.trigger === "scheduled" ? m.triggerScheduled : m.triggerManual,
          )}
        </DescriptionItem>
      </DescriptionList>
      <details className="border-t border-border pt-3 text-sm">
        <summary className="w-fit cursor-pointer font-medium">
          {intl.formatMessage(m.technicalDetails)}
        </summary>
        <Box display="flex" flexDirection="column" spacing="1u" paddingTop="1.5u">
          <Row width="auto" wrap="wrap" constrainChildren={false} spacing="1.5u" spacingY="0">
            <Text tagName="span" tone="subtle" size="inherit">
              {intl.formatMessage(m.failureCode)}
            </Text>
            <code className="break-all">{report.errorCode ?? "qa_scan_failed"}</code>
          </Row>
          <Row spacing="1.5u" spacingY="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <Text tagName="span" tone="subtle" size="inherit">
              {intl.formatMessage(m.runId)}
            </Text>
            <code className="select-all break-all">{report.id}</code>
            <CopyButton value={report.id}>{intl.formatMessage(m.copyRunId)}</CopyButton>
          </Row>
        </Box>
      </details>
    </section>
  );
}

export function QaNotice({
  message,
  onRetry,
  actionLabel,
  actionDisabled,
  intent,
}: {
  message: string;
  /** Something the scan could not check, which the counts don't show. */
  intent?: "warning";
  onRetry?: () => void;
  /** Replaces the default "Retry" label. */
  actionLabel?: string;
  actionDisabled?: boolean;
}) {
  const intl = useIntl();
  return (
    <Alert
      announce={intent === "warning" ? "static" : "urgent"}
      intent={intent}
      size={intent === "warning" ? "compact" : "default"}
    >
      {intent === "warning" ? <WarningIcon weight="fill" /> : null}
      <AlertDescription layout="row">
        <Text tagName="span" size="inherit" tone="content">
          {message}
        </Text>
        {onRetry ? (
          <Button
            variant={actionLabel ? "default" : "outline"}
            size="sm"
            disabled={actionDisabled}
            onClick={onRetry}
          >
            {actionLabel ?? intl.formatMessage(m.retry)}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
function StopScanButton({ onStop, isStopping }: { onStop: () => void; isStopping?: boolean }) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // Close once the stop request settles; the page then shows the stopped scan.
    if (!isStopping) setOpen(false);
  }, [isStopping]);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="outline" size="sm">
          {intl.formatMessage(m.stopScan)}
        </Button>
      }
      title={intl.formatMessage(m.stopScanTitle)}
      description={intl.formatMessage(m.stopScanBody)}
      cancelLabel={intl.formatMessage(m.keepRunning)}
      confirmLabel={intl.formatMessage(m.stopScan)}
      icon={StopCircleIcon}
      destructive
      pending={isStopping}
      onConfirm={onStop}
    />
  );
}

function QaRunningStatus({
  report,
  onStop,
  isStopping,
}: {
  report: RunStatusReport;
  onStop?: () => void;
  isStopping?: boolean;
}) {
  const intl = useIntl();
  const now = useNow(NOW_TICK_MS);
  const startedAt = report.startedAt ?? report.createdAt;
  // Older servers omit the heartbeat; without it a long scan cannot be told from a stuck one.
  const stalled = report.updatedAt
    ? now - new Date(report.updatedAt).getTime() > QA_SCAN_STALL_MS
    : false;
  const stopAction = onStop ? <StopScanButton onStop={onStop} isStopping={isStopping} /> : null;
  if (stalled && report.updatedAt) {
    return (
      <Alert announce="polite" intent="warning">
        <AlertTitle>{intl.formatMessage(m.stalledTitle)}</AlertTitle>
        <AlertDescription layout="row">
          <span className="max-w-prose text-pretty">
            <FormattedMessage
              {...m.stalledBody}
              values={{ time: <RelativeTime value={report.updatedAt} now={now} /> }}
            />
          </span>
          {stopAction}
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert announce="polite">
      <AlertDescription layout="row">
        <Rows tagName="span" spacing="0.5u">
          <Text tagName="span" size="inherit">
            {intl.formatMessage(m.running)}
          </Text>
          <Text tagName="span" size="xsmall" tone="subtle">
            <FormattedMessage
              {...m.runningStartedAt}
              values={{ time: <RelativeTime value={startedAt} now={now} /> }}
            />
          </Text>
        </Rows>
        {stopAction}
      </AlertDescription>
    </Alert>
  );
}

export function QaRunStatus({
  report,
  onRetry,
  isRetrying,
  lastSuccessfulAt,
  lastSuccessfulAction,
  compact,
  onStop,
  isStopping,
}: {
  report?: RunStatusReport;
  onRetry?: () => void;
  isRetrying?: boolean;
  /** Offered while the scan runs, to members who can start scans. */
  onStop?: () => void;
  isStopping?: boolean;
  lastSuccessfulAt?: string | null;
  lastSuccessfulAction?: ReactNode;
  compact?: boolean;
}) {
  const intl = useIntl();
  if (!report)
    return (
      <QaNotice
        message={intl.formatMessage(m.notScanned)}
        onRetry={onRetry}
        actionLabel={intl.formatMessage(m.runFirstScan)}
        actionDisabled={isRetrying}
      />
    );
  if (report.status === "failed")
    return (
      <QaFailureStatus
        report={report}
        onRetry={onRetry}
        isRetrying={isRetrying}
        lastSuccessfulAt={lastSuccessfulAt}
        lastSuccessfulAction={lastSuccessfulAction}
        compact={compact}
      />
    );
  if (report.status !== "succeeded") {
    if (compact) {
      return (
        <Box role="status">
          <QaNotice message={intl.formatMessage(m.running)} />
        </Box>
      );
    }
    return <QaRunningStatus report={report} onStop={onStop} isStopping={isStopping} />;
  }
  const skipped = Object.entries(report.summary.skippedChecksByLocale ?? {})
    .map(
      ([locale, checks]) =>
        `${locale}: ${checks.map((check) => intl.formatMessage(check === "spelling" ? m.spelling : m.check)).join(", ")}`,
    )
    .join("; ");
  return (
    <Rows spacing="1u" role="status">
      <Text size="small" numeric="tabular">
        {[
          intl.formatMessage(m.summarySegments, { count: report.segmentCount }),
          report.completedAt
            ? intl.formatMessage(m.lastChecked, {
                date: intl.formatDate(report.completedAt, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
              })
            : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {skipped ? (
        <QaNotice intent="warning" message={intl.formatMessage(m.skipped, { checks: skipped })} />
      ) : null}
      {report.summary.guidelineCheckHaltCode || report.summary.guidelineChecksIncomplete ? (
        <QaNotice intent="warning" message={intl.formatMessage(m.guidelineCheckHalted)} />
      ) : null}
      {report.summary.estimationIncomplete ? (
        <QaNotice intent="warning" message={intl.formatMessage(m.qualityEstimateIncomplete)} />
      ) : null}
      {report.summary.uncheckedSegmentCount ? (
        <QaNotice
          intent="warning"
          message={intl.formatMessage(m.uncheckedSegments, {
            count: report.summary.uncheckedSegmentCount,
          })}
        />
      ) : null}
      {report.summary.carryIncomplete ? (
        <QaNotice intent="warning" message={intl.formatMessage(m.carryIncomplete)} />
      ) : null}
      {report.summary.scoreUnavailable ? (
        <QaNotice intent="warning" message={intl.formatMessage(m.scoreUnavailable)} />
      ) : null}
      {!report.summary.checkVersion ? (
        <QaNotice intent="warning" message={intl.formatMessage(m.legacy)} />
      ) : null}
    </Rows>
  );
}
