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
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { useFailureNotice, type FailureNoticeState } from "@/components/ui/failure-notice";
import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { PageHeader } from "@/components/ui/page-header";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import type {
  MemoryInterchangeAttemptResponse,
  MemoryInterchangeAttemptStatus,
  MemoryInterchangeDiagnostic,
} from "@/lib/go-svc/go-svc-client.types";
import { LoadError } from "@/components/ui/load-error";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";
import {
  groupMemoryImportIssues,
  memoryImportOutcome,
  otherMemoryImportDiagnostics,
  readMemoryImportReview,
  readMemoryImportSaved,
  type MemoryImportOutcome,
} from "@/lib/memory/memory-import-review";

import { TM_IMPORT_STATUS_KINDS } from "../../../_components/tm-import-status-kind";
import { tmImportAttemptDetailMessages as messages } from "./tm-import-attempt-detail.messages";
import { TmImportOutcome } from "./tm-import-outcome";
import { tmImportOutcomeMessages } from "./tm-import-outcome.messages";
import { TmImportProgress } from "./tm-import-progress";
import { TmImportReview } from "./tm-import-review";

const IMPORT_COUNT_FIELDS = [
  ["totalRead", messages.totalRead],
  ["created", messages.created],
  ["updated", messages.updated],
  ["variantCreated", messages.variants],
  ["skipped", messages.skipped],
  ["warned", messages.warnings],
  ["failed", messages.failedCount],
] as const;

type InterchangeCountItem = {
  label: (typeof IMPORT_COUNT_FIELDS)[number][1] | typeof messages.entriesExported;
  value: number;
};

export function memoryInterchangeCountItems(attempt: {
  operation: "import" | "export";
  counts: Record<string, unknown> | null;
}): InterchangeCountItem[] {
  const counts = attempt.counts;
  if (!counts) return [];
  if (attempt.operation === "export") {
    const entries = counts.entries;
    return typeof entries === "number" && Number.isFinite(entries)
      ? [{ label: messages.entriesExported, value: entries }]
      : [];
  }
  return IMPORT_COUNT_FIELDS.map(([key, label]) => ({
    label,
    value: typeof counts[key] === "number" ? counts[key] : 0,
  }));
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export type MemoryInterchangeReportSample = {
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
};

export function memoryInterchangeReportSamples(attempt: {
  counts: Record<string, unknown> | null;
}): MemoryInterchangeReportSample[] {
  const raw = attempt.counts?.samples;
  if (!Array.isArray(raw)) return [];
  const samples: MemoryInterchangeReportSample[] = [];
  for (const item of raw.slice(0, 5)) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.sourceText !== "string" || typeof record.targetText !== "string") continue;
    samples.push({
      sourceLocale: typeof record.sourceLocale === "string" ? record.sourceLocale : "",
      targetLocale: typeof record.targetLocale === "string" ? record.targetLocale : "",
      sourceText: record.sourceText,
      targetText: record.targetText,
    });
  }
  return samples;
}

class ImportReportRequestError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ImportReportRequestError";
    this.status = status;
  }
}

export function TmInterchangeFailureDetails({
  failureCode,
  failureMessage,
}: {
  failureCode: string | null;
  failureMessage?: string | null;
}) {
  const message = failureMessage?.trim();
  if (!failureCode && !message) return null;
  return (
    <>
      {failureCode ? (
        <MetadataItem label={<FormattedMessage {...messages.failureCode} />}>
          <code>{failureCode}</code>
        </MetadataItem>
      ) : null}
      {message ? (
        <MetadataItem label={<FormattedMessage {...messages.failureMessage} />}>
          {message}
        </MetadataItem>
      ) : null}
    </>
  );
}

function MetadataItem({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Rows spacing="0.5u" minWidth="0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="wrap-break-word text-sm text-foreground">{children}</dd>
    </Rows>
  );
}

function ImportStatusBadge({
  status,
  outcome,
}: {
  status: MemoryInterchangeAttemptStatus;
  outcome: MemoryImportOutcome | null;
}) {
  if (outcome === "nothing" || outcome === "partial" || outcome === "cancelled") {
    return (
      <StatusBadge
        status={outcome === "nothing" ? "failed" : outcome === "partial" ? "problem" : "stopped"}
      >
        <FormattedMessage
          {...(outcome === "nothing"
            ? tmImportOutcomeMessages.nothingTitle
            : outcome === "partial"
              ? tmImportOutcomeMessages.partialTitle
              : tmImportOutcomeMessages.cancelledTitle)}
        />
      </StatusBadge>
    );
  }
  const message =
    status === "upload_pending"
      ? messages.uploadPending
      : status === "queued"
        ? messages.queued
        : status === "preview_completed"
          ? messages.previewCompleted
          : status === "running"
            ? messages.running
            : status === "completed"
              ? messages.completed
              : status === "partially_successful"
                ? messages.partiallySuccessful
                : messages.failed;

  return (
    <StatusBadge status={TM_IMPORT_STATUS_KINDS[status]}>
      <FormattedMessage {...message} />
    </StatusBadge>
  );
}

export function TmImportDiagnosticList({
  diagnostics,
}: {
  diagnostics: MemoryInterchangeDiagnostic[];
}) {
  return (
    <List variant="divided" frame="outline">
      {diagnostics.map((diagnostic, index) => (
        <Box
          tagName="li"
          key={`${diagnostic.code}-${diagnostic.unitIndex ?? index}`}
          padding="1.5u"
          display="flex"
          flexDirection="column"
          spacing="0.5u"
        >
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <Badge variant={diagnostic.severity === "error" ? "destructive" : "warning"}>
              {diagnostic.severity}
            </Badge>
            <code className="text-xs text-muted-foreground">{diagnostic.code}</code>
            {diagnostic.unitIndex !== undefined ? (
              <TypographyP size="xsmall" tone="subtle">
                <FormattedMessage
                  {...messages.diagnosticUnit}
                  values={{ unit: diagnostic.unitIndex }}
                />
              </TypographyP>
            ) : null}
            {diagnostic.tuid ? (
              <code className="text-xs text-muted-foreground">TUID {diagnostic.tuid}</code>
            ) : null}
          </Row>
          <TypographyP size="small">{diagnostic.message}</TypographyP>
        </Box>
      ))}
    </List>
  );
}

export function TmImportAttemptDetail({
  organizationSlug,
  memoryId,
  attemptId,
  currentUserId,
  canWriteMemories,
}: {
  organizationSlug: string;
  memoryId: string;
  attemptId: string;
  currentUserId: string;
  canWriteMemories: boolean;
}) {
  const intl = useIntl();
  /** For the buttons in the header. */
  const headerFailure = useFailureNotice();
  /** For the buttons of the step or the result below it. */
  const stepFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const [downloadPending, setDownloadPending] = useState(false);
  const confirmImport = useMutation({
    onMutate: stepFailure.clear,
    mutationFn: async () => {
      try {
        return await goSvcClient.memory.entries.queueImport(organizationSlug, memoryId, {
          attemptId,
          mode: "apply",
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(messages.importEntriesFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["translation-memory-import-attempt", organizationSlug, memoryId, attemptId],
      });
    },
    onError: (error) => stepFailure.show(intl.formatMessage(messages.importEntriesFailed), error),
  });
  const attemptQuery = useQuery({
    queryKey: ["translation-memory-import-attempt", organizationSlug, memoryId, attemptId],
    enabled: !goSvcLoading,
    queryFn: async ({ signal }) => {
      try {
        return await goSvcClient.memory.importAttempts.get(organizationSlug, memoryId, attemptId, {
          signal,
        });
      } catch (error) {
        throw new ImportReportRequestError(
          typeof error === "object" &&
            error !== null &&
            "status" in error &&
            typeof error.status === "number"
            ? error.status
            : 500,
          error instanceof Error ? error.message : intl.formatMessage(messages.errorTitle),
        );
      }
    },
    refetchInterval: (query) => {
      const attempt = query.state.data?.memoryImportAttempt;
      if (!attempt || !["upload_pending", "queued", "running"].includes(attempt.status)) {
        return false;
      }
      // Someone is waiting for the preview to go on; an import can finish on its own.
      return attempt.mode === "preview" ? 1_500 : 3_000;
    },
  });
  const memoryQuery = useQuery({
    queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
    queryFn: ({ signal }) =>
      fetchTranslationMemory({
        client: goSvcClient,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.errorDescription),
      }),
  });
  if (attemptQuery.isPending) {
    return (
      <Box
        tagName="main"
        centered
        width="full"
        maxWidth="wide"
        display="grid"
        spacing="2u"
        aria-label={intl.formatMessage(messages.loading)}
      >
        <Skeleton height={8} width={48} />
        <Skeleton height={32} width="full" />
        <Skeleton height={56} width="full" />
      </Box>
    );
  }

  if (attemptQuery.isError) {
    const unavailable =
      attemptQuery.error instanceof ImportReportRequestError &&
      [401, 403, 404].includes(attemptQuery.error.status);
    return (
      <Box
        tagName="main"
        centered
        width="full"
        maxWidth="article"
        display="flex"
        flexDirection="column"
        spacing="2u"
        paddingY="6u"
      >
        <LoadError
          titleTagName="h1"
          title={
            <FormattedMessage
              {...(unavailable ? messages.unavailableTitle : messages.errorTitle)}
            />
          }
          description={
            <FormattedMessage
              {...(unavailable ? messages.unavailableDescription : messages.errorDescription)}
            />
          }
          onRetry={unavailable ? undefined : () => void attemptQuery.refetch()}
        />
      </Box>
    );
  }

  const { memoryImportAttempt: attempt, diagnostics } =
    attemptQuery.data as MemoryInterchangeAttemptResponse;
  const memoryLabel = memoryQuery.data?.name ?? attempt.memoryId;
  const affectedEntriesUrl = `/org/${organizationSlug}/translation-memories/${memoryId}?origin=import&importBatchId=${encodeURIComponent(attempt.importBatchId)}`;
  // A completed export's file, or the list of every change an import makes.
  const downloadExport = async (
    failure: FailureNoticeState,
    query: { report?: "skipped" } = {},
  ) => {
    setDownloadPending(true);
    failure.clear();
    try {
      const signed = await goSvcClient.memory.importAttempts.downloadUrl(
        organizationSlug,
        memoryId,
        attemptId,
        {},
        query,
      );
      const response = await fetch(signed.url);
      if (!response.ok) throw new Error(intl.formatMessage(messages.downloadFailed));
      saveBlob(await response.blob(), signed.filename ?? `translation-memory.${attempt.format}`);
    } catch (error) {
      const title = intl.formatMessage(messages.downloadFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    } finally {
      setDownloadPending(false);
    }
  };
  const downloadReport = async () => {
    setDownloadPending(true);
    headerFailure.clear();
    try {
      const report = await goSvcClient.memory.importAttempts.report(
        organizationSlug,
        memoryId,
        attemptId,
      );
      saveBlob(report.blob, report.filename ?? `translation-memory-import-${attemptId}.json`);
    } catch {
      headerFailure.show(intl.formatMessage(messages.downloadFailed));
    } finally {
      setDownloadPending(false);
    }
  };
  const canImport =
    canWriteMemories &&
    memoryQuery.isSuccess &&
    memoryQuery.data != null &&
    memoryQuery.data.status !== "archived";
  const canConfirmPreviewImport = canImport && attempt.createdByUserId === currentUserId;
  const outcome = memoryImportOutcome(attempt);
  const issues = outcome
    ? groupMemoryImportIssues(
        attempt.status === "failed"
          ? null
          : (readMemoryImportReview(attempt.counts)?.summary ?? null),
        diagnostics,
      )
    : [];
  const listedDiagnostics = outcome
    ? otherMemoryImportDiagnostics(issues, diagnostics)
    : diagnostics;
  const savedNothing =
    outcome !== null && Object.values(readMemoryImportSaved(attempt.counts)).every((n) => n === 0);
  const importReview =
    attempt.operation === "import" &&
    attempt.status === "preview_completed" &&
    canConfirmPreviewImport
      ? readMemoryImportReview(attempt.counts)
      : null;
  const countItems = memoryInterchangeCountItems(attempt);
  const reportSamples = memoryInterchangeReportSamples(attempt);
  const showReportSamples =
    (attempt.status === "completed" ||
      attempt.status === "partially_successful" ||
      attempt.status === "preview_completed") &&
    reportSamples.length > 0;
  const filename =
    (attempt.operation === "export" ? attempt.resultFilename : attempt.sourceFilename) ||
    intl.formatMessage(messages.unknown);
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="wide"
      display="flex"
      flexDirection="column"
      spacing="3u"
      data-testid="page-translation-memory-import"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.back} />,
          link: <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}`} />,
        }}
        title={
          <FormattedMessage
            {...(attempt.operation === "export" ? messages.exportTitle : messages.title)}
          />
        }
        badge={<ImportStatusBadge status={attempt.status} outcome={outcome} />}
        description={
          importReview ? (
            filename
          ) : (
            <FormattedMessage
              {...(attempt.operation === "export" ? messages.exportSubtitle : messages.subtitle)}
            />
          )
        }
        actions={
          attempt.operation === "import" ? (
            <>
              {importReview ? null : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={downloadPending}
                  onClick={() => void downloadReport()}
                >
                  <FormattedMessage {...messages.download} />
                </Button>
              )}
              {(attempt.status === "completed" || attempt.status === "partially_successful") &&
              !savedNothing ? (
                <Button render={<OrgNavLink href={affectedEntriesUrl} />}>
                  <FormattedMessage {...messages.affectedEntries} />
                </Button>
              ) : null}
            </>
          ) : attempt.status === "completed" && attempt.resultReady ? (
            <Button
              type="button"
              disabled={downloadPending}
              onClick={() => void downloadExport(headerFailure)}
            >
              <FormattedMessage {...messages.downloadExport} />
            </Button>
          ) : null
        }
      />
      {headerFailure.notice}

      {outcome ? (
        <TmImportOutcome
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          attempt={attempt}
          outcome={outcome}
          issues={issues}
          canImport={canImport}
          downloading={downloadPending}
          onDownloadSkipped={() => void downloadExport(stepFailure, { report: "skipped" })}
          failure={stepFailure}
        />
      ) : null}

      {!outcome && attempt.status === "partially_successful" ? (
        <Alert>
          <AlertTitle>
            <FormattedMessage {...messages.partiallySuccessful} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...messages.partialNextStep} />
          </AlertDescription>
        </Alert>
      ) : null}

      {attempt.operation === "import" &&
      (attempt.status === "queued" || attempt.status === "running") ? (
        <TmImportProgress
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          attempt={attempt}
          canCancel={canConfirmPreviewImport}
        />
      ) : null}

      {importReview ? (
        <TmImportReview
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          attempt={attempt}
          review={importReview}
          localeCoverage={memoryQuery.data?.localeCoverage ?? []}
          downloading={downloadPending}
          onDownloadReport={() => void downloadExport(stepFailure)}
          failure={stepFailure}
          onChanged={() => attemptQuery.refetch()}
        />
      ) : null}

      {attempt.operation === "import" &&
      attempt.status === "preview_completed" &&
      canConfirmPreviewImport &&
      !importReview ? (
        <Alert>
          <AlertTitle>
            <FormattedMessage {...messages.previewCompleted} />
          </AlertTitle>
          <AlertDescription layout="row">
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.previewReadyBanner} />
            </Text>
            <Button
              type="button"
              disabled={confirmImport.isPending}
              onClick={() => confirmImport.mutate()}
            >
              <FormattedMessage {...messages.importEntries} />
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {importReview || outcome ? null : stepFailure.notice}

      {importReview ? null : (
        <>
          <Card>
            <CardHeader>
              <CardTitle typographyRole="section-title">
                <FormattedMessage {...messages.overview} />
              </CardTitle>
              <CardAction>
                <ImportStatusBadge status={attempt.status} outcome={outcome} />
              </CardAction>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
                <MetadataItem label={<FormattedMessage {...messages.translationMemory} />}>
                  {memoryLabel}
                </MetadataItem>
                <MetadataItem
                  label={
                    <FormattedMessage
                      {...(attempt.operation === "export" ? messages.exportedBy : messages.actor)}
                    />
                  }
                >
                  {attempt.actorDisplayName || intl.formatMessage(messages.systemActor)}
                </MetadataItem>
                <MetadataItem label={<FormattedMessage {...messages.started} />}>
                  {intl.formatDate(new Date(attempt.createdAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </MetadataItem>
                <MetadataItem label={<FormattedMessage {...messages.completedAt} />}>
                  {attempt.completedAt
                    ? intl.formatDate(new Date(attempt.completedAt), {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })
                    : intl.formatMessage(messages.unknown)}
                </MetadataItem>
                <MetadataItem label={<FormattedMessage {...messages.filename} />}>
                  {filename}
                </MetadataItem>
                <MetadataItem label={<FormattedMessage {...messages.byteSize} />}>
                  {attempt.sourceByteSize === null
                    ? intl.formatMessage(messages.unknown)
                    : intl.formatNumber(attempt.sourceByteSize, {
                        style: "unit",
                        unit: "byte",
                        unitDisplay: "short",
                      })}
                </MetadataItem>
                <MetadataItem label={<FormattedMessage {...messages.format} />}>
                  {attempt.format.toUpperCase()}
                </MetadataItem>
                <MetadataItem label={<FormattedMessage {...messages.sourceLanguage} />}>
                  {attempt.headerSrclang || intl.formatMessage(messages.unknown)}
                </MetadataItem>
                <MetadataItem label={<FormattedMessage {...messages.status} />}>
                  <ImportStatusBadge status={attempt.status} outcome={outcome} />
                </MetadataItem>
                <TmInterchangeFailureDetails
                  failureCode={attempt.failureCode}
                  failureMessage={attempt.failureMessage}
                />
                <MetadataItem label={<FormattedMessage {...messages.sha256} />}>
                  <code className="break-all">{attempt.sourceSha256}</code>
                </MetadataItem>
                <MetadataItem label={<FormattedMessage {...messages.options} />}>
                  <pre className="overflow-x-auto whitespace-pre-wrap">
                    {JSON.stringify(attempt.options, null, 2)}
                  </pre>
                </MetadataItem>
              </dl>
            </CardContent>
          </Card>

          {outcome ? null : (
            <Card>
              <CardHeader>
                <CardTitle typographyRole="section-title">
                  <FormattedMessage {...messages.results} />
                </CardTitle>
              </CardHeader>
              <CardContent>
                {countItems.length > 0 ? (
                  <dl
                    className={
                      countItems.length === 1
                        ? "grid max-w-xs gap-3"
                        : "grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
                    }
                  >
                    {countItems.map(({ label, value }) => (
                      <Box key={label.id} borderRadius="panel" background="faint" padding="1.5u">
                        <dt className="text-xs text-muted-foreground">
                          <FormattedMessage {...label} />
                        </dt>
                        <dd className="mt-1 text-xl font-semibold">{intl.formatNumber(value)}</dd>
                      </Box>
                    ))}
                  </dl>
                ) : (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage
                      {...(attempt.operation === "export"
                        ? messages.pendingExportCounts
                        : messages.pendingCounts)}
                    />
                  </TypographyP>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {showReportSamples && !importReview ? (
        <Card>
          <CardHeader>
            <CardTitle typographyRole="section-title">
              <FormattedMessage {...messages.sampleEntries} />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <List variant="divided" frame="outline">
              {reportSamples.map((sample, index) => (
                <Box
                  tagName="li"
                  key={`${sample.sourceLocale}-${sample.targetLocale}-${index}`}
                  padding="1.5u"
                  display="flex"
                  flexDirection="column"
                  spacing="0.5u"
                >
                  <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                    {sample.sourceLocale ? (
                      <Badge variant="secondary">
                        <Language locale={sample.sourceLocale} show="code" />
                      </Badge>
                    ) : null}
                    <Text tagName="span" size="small" tone="content">
                      <MessageText text={sample.sourceText} />
                    </Text>
                  </Row>
                  <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                    {sample.targetLocale ? (
                      <Badge variant="secondary">
                        <Language locale={sample.targetLocale} show="code" />
                      </Badge>
                    ) : null}
                    <Text tagName="span" size="small" tone="subtle">
                      <MessageText text={sample.targetText} />
                    </Text>
                  </Row>
                </Box>
              ))}
            </List>
          </CardContent>
        </Card>
      ) : null}

      {attempt.operation === "import" &&
      (!(importReview || outcome) || listedDiagnostics.length > 0) ? (
        <Card>
          <CardHeader>
            <CardTitle typographyRole="section-title">
              <FormattedMessage {...messages.diagnostics} />
            </CardTitle>
          </CardHeader>
          <CardContent spacing="2u">
            {attempt.diagnosticsAvailability === "expired" ? (
              <Alert>
                <AlertTitle>
                  <FormattedMessage {...messages.diagnosticsExpiredTitle} />
                </AlertTitle>
                <AlertDescription>
                  <FormattedMessage {...messages.diagnosticsExpiredDescription} />
                </AlertDescription>
              </Alert>
            ) : (
              <>
                {attempt.diagnosticsTruncated ? (
                  <Alert>
                    <AlertTitle>
                      <FormattedMessage {...messages.diagnosticsTruncatedTitle} />
                    </AlertTitle>
                    <AlertDescription>
                      <FormattedMessage {...messages.diagnosticsTruncatedDescription} />
                    </AlertDescription>
                  </Alert>
                ) : null}
                {listedDiagnostics.length > 0 ? (
                  <TmImportDiagnosticList diagnostics={listedDiagnostics} />
                ) : (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.noDiagnostics} />
                  </TypographyP>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}
    </Box>
  );
}
