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
import { useEffect, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ProjectQaReport } from "@/lib/qa/qa-report-client";
import { qaMessages as m } from "./qa.messages";
import { StopCircleIcon } from "@phosphor-icons/react";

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

/** Formats a past timestamp as "5 minutes ago", picking the largest whole unit. */
function useRelativeTime() {
  const intl = useIntl();
  return (date: string, now: number) => {
    const seconds = Math.round((new Date(date).getTime() - now) / 1000);
    const minutes = Math.round(seconds / 60);
    const hours = Math.round(minutes / 60);
    if (Math.abs(seconds) < 60) return intl.formatRelativeTime(Math.min(seconds, 0), "second");
    if (Math.abs(minutes) < 60) return intl.formatRelativeTime(minutes, "minute");
    if (Math.abs(hours) < 24) return intl.formatRelativeTime(hours, "hour");
    return intl.formatRelativeTime(Math.round(hours / 24), "day");
  };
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
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const reason = intl.formatMessage(failureMessage(report.errorCode));
  const stopped = report.errorCode === CANCELLED_CODE;
  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={stopped ? "secondary" : "destructive"}>
          {intl.formatMessage(stopped ? m.scanStoppedBadge : m.scanFailed)}
        </Badge>
        <span className="text-pretty text-muted-foreground">{reason}</span>
      </div>
    );
  }
  const attemptedAt = report.startedAt ?? report.createdAt;
  return (
    <section
      role={stopped ? "status" : "alert"}
      className={
        stopped
          ? "flex flex-col gap-4 rounded-lg border border-border bg-muted/30 p-4 sm:p-5"
          : "flex flex-col gap-4 rounded-lg border border-destructive-border bg-destructive-muted p-4 sm:p-5"
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-prose flex-col gap-1">
          <h3
            className={
              stopped
                ? "text-balance text-base font-semibold"
                : "text-balance text-base font-semibold text-destructive"
            }
          >
            {intl.formatMessage(stopped ? m.scanStopped : m.scanFailed)}
          </h3>
          <p className="text-pretty text-sm">{reason}</p>
          <p className="text-pretty text-sm text-muted-foreground">
            {intl.formatMessage(m.failedNoResults)}
          </p>
        </div>
        {onRetry ? (
          <Button variant="outline" size="sm" disabled={isRetrying} onClick={onRetry}>
            {intl.formatMessage(stopped ? m.runScanAgain : m.retryScan)}
          </Button>
        ) : null}
      </div>
      {lastSuccessfulAt || lastSuccessfulAction ? (
        <div className="flex flex-wrap items-center gap-2">
          {lastSuccessfulAt ? (
            <p className="text-pretty text-sm">
              {intl.formatMessage(m.lastCompleted, {
                date: intl.formatDate(lastSuccessfulAt, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
              })}
            </p>
          ) : null}
          {lastSuccessfulAction}
        </div>
      ) : null}
      <dl className="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        <div className="flex gap-2">
          <dt className="text-muted-foreground">{intl.formatMessage(m.attemptedAt)}</dt>
          <dd className="tabular-nums">
            {intl.formatDate(attemptedAt, { dateStyle: "medium", timeStyle: "short" })}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-muted-foreground">{intl.formatMessage(m.trigger)}</dt>
          <dd>
            {intl.formatMessage(
              report.trigger === "scheduled" ? m.triggerScheduled : m.triggerManual,
            )}
          </dd>
        </div>
      </dl>
      <details className="border-t border-border pt-3 text-sm">
        <summary className="w-fit cursor-pointer font-medium">
          {intl.formatMessage(m.technicalDetails)}
        </summary>
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex flex-wrap gap-x-3">
            <span className="text-muted-foreground">{intl.formatMessage(m.failureCode)}</span>
            <code className="break-all">{report.errorCode ?? "qa_scan_failed"}</code>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-muted-foreground">{intl.formatMessage(m.runId)}</span>
            <code className="select-all break-all">{report.id}</code>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(report.id).then(
                  () => setCopyState("copied"),
                  () => setCopyState("failed"),
                );
              }}
            >
              {intl.formatMessage(copyState === "copied" ? m.copiedRunId : m.copyRunId)}
            </Button>
            {copyState === "failed" ? (
              <span role="status">{intl.formatMessage(m.copyRunIdFailed)}</span>
            ) : null}
          </div>
        </div>
      </details>
    </section>
  );
}

export function QaNotice({
  message,
  onRetry,
  actionLabel,
  actionDisabled,
}: {
  message: string;
  onRetry?: () => void;
  /** Replaces the default "Retry" label. */
  actionLabel?: string;
  actionDisabled?: boolean;
}) {
  const intl = useIntl();
  return (
    <Alert>
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>{message}</span>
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
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" size="sm" />}>
        {intl.formatMessage(m.stopScan)}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{intl.formatMessage(m.stopScanTitle)}</AlertDialogTitle>
          <AlertDialogDescription>{intl.formatMessage(m.stopScanBody)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{intl.formatMessage(m.keepRunning)}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={isStopping} onClick={onStop}>
            <StopCircleIcon data-icon="inline-start" />
            {intl.formatMessage(m.stopScan)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
  const relativeTime = useRelativeTime();
  const startedAt = report.startedAt ?? report.createdAt;
  // Older servers omit the heartbeat; without it a long scan cannot be told from a stuck one.
  const stalled = report.updatedAt
    ? now - new Date(report.updatedAt).getTime() > QA_SCAN_STALL_MS
    : false;
  const stopAction = onStop ? <StopScanButton onStop={onStop} isStopping={isStopping} /> : null;
  if (stalled && report.updatedAt) {
    return (
      <Alert role="status" className="border-warning-border bg-warning-muted">
        <AlertTitle>{intl.formatMessage(m.stalledTitle)}</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-foreground">
          <span className="max-w-prose text-pretty">
            {intl.formatMessage(m.stalledBody, { time: relativeTime(report.updatedAt, now) })}
          </span>
          {stopAction}
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert role="status">
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex flex-col gap-1">
          <span>{intl.formatMessage(m.running)}</span>
          <span className="text-xs text-muted-foreground">
            {intl.formatMessage(m.runningStartedAt, { time: relativeTime(startedAt, now) })}
          </span>
        </span>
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
        <div role="status">
          <QaNotice message={intl.formatMessage(m.running)} />
        </div>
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
    <div className="flex flex-col gap-2" role="status">
      <p className="text-sm tabular-nums">
        {[
          intl.formatMessage(m.summarySegments, { count: report.segmentCount }),
          intl.formatMessage(m.summaryErrors, { count: report.errorCount }),
          intl.formatMessage(m.summaryWarnings, { count: report.warningCount }),
        ].join(" · ")}
      </p>
      {report.completedAt ? (
        <p className="text-xs text-muted-foreground">
          {intl.formatMessage(m.lastChecked, {
            date: intl.formatDate(report.completedAt, { dateStyle: "medium", timeStyle: "short" }),
          })}
        </p>
      ) : null}
      {skipped ? <QaNotice message={intl.formatMessage(m.skipped, { checks: skipped })} /> : null}
      {report.summary.guidelineCheckHaltCode || report.summary.guidelineChecksIncomplete ? (
        <QaNotice message={intl.formatMessage(m.guidelineCheckHalted)} />
      ) : null}
      {report.summary.estimationIncomplete ? (
        <QaNotice message={intl.formatMessage(m.qualityEstimateIncomplete)} />
      ) : null}
      {report.summary.uncheckedSegmentCount ? (
        <QaNotice
          message={intl.formatMessage(m.uncheckedSegments, {
            count: report.summary.uncheckedSegmentCount,
          })}
        />
      ) : null}
      {report.summary.carryIncomplete ? (
        <QaNotice message={intl.formatMessage(m.carryIncomplete)} />
      ) : null}
      {report.summary.scoreUnavailable ? (
        <QaNotice message={intl.formatMessage(m.scoreUnavailable)} />
      ) : null}
      {!report.summary.checkVersion ? <QaNotice message={intl.formatMessage(m.legacy)} /> : null}
    </div>
  );
}
