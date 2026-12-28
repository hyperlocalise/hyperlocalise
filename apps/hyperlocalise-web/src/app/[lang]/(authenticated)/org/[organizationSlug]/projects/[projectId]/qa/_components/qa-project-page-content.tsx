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
import { useKeptFilters } from "@/components/app-shell/store/use-kept-filters";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { QaIcon } from "@/components/ui/app-icons";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react-lite";
import { ClockCounterClockwiseIcon, GearIcon } from "@phosphor-icons/react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { LoadError } from "@/components/ui/load-error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { QaCleanScan } from "@/packages/qa/reviewing-findings/qa-clean-scan";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import {
  QaExportMenu,
  triggerQaExportDownload,
  type QaExportFormat,
  type QaExportProgress,
} from "@/packages/qa/reviewing-findings/qa-export-menu";
import {
  QaFindingsSkeleton,
  QaNoFindings,
} from "@/packages/qa/reviewing-findings/qa-findings-skeleton";
import { WorkspaceQaFindingsTable } from "@/components/qa/workspace-qa-findings-table";
import { QaOverviewBackdrop } from "@/components/qa/qa-overview-backdrop";
import { useAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { qaCheckLabel } from "@/packages/qa/setting-checks/qa-check-label";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { QaFindingFilterBar } from "@/packages/qa/reviewing-findings/qa-finding-filter-bar";
import {
  QA_SCAN_STALL_MS,
  QaNotice,
  QaRunStatus,
} from "@/packages/qa/following-scans/qa-run-status";
import { qaMessages as m } from "@/packages/qa/reviewing-findings/qa.messages";
import { qaScanMessages } from "@/packages/qa/following-scans/qa-scan.messages";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useIsUnconfirmed } from "@/lib/harmonia/use-is-unconfirmed";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";
import { createProjectQaReportClient } from "@/lib/qa/qa-report-client";
import type { ProjectQaFinding } from "@/packages/qa/reviewing-findings/qa-finding";
import type { ProjectQaReport } from "@/packages/qa/following-scans/qa-report";
import type { ProjectQaSettingsUpdate } from "@/packages/qa/setting-checks/qa-settings";
import {
  buildQaScorecardCsv,
  buildQaScorecardXlsx,
  QA_EXPORT_CSV_CONTENT_TYPE,
  QA_EXPORT_XLSX_CONTENT_TYPE,
  QA_EXPORT_PAGE_SIZE,
  QA_SCORECARD_MAX_FINDINGS,
  qaScorecardFilename,
} from "@/lib/qa/qa-scorecard";
import { workspaceQaReportsQueryKey } from "@/lib/qa/use-workspace-qa-reports";
import { PageHeader } from "@/components/ui/page-header";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { phraseMatcher } from "@/components/ui/search-match-ranges";
import { ProjectPageShell } from "../../_components/project-page-shell";
import { QA_FILTER_ALL } from "@/packages/qa/reviewing-findings/qa-filters-store";
import { QaProjectUiStoreProvider, useQaProjectUiStore } from "../store/qa-project-store-context";
import { qaProjectMessages as messages } from "../qa-project.messages";
import {
  QaProjectBreakdown,
  QaProjectOverview,
  qaBreakdownCounts,
} from "@/packages/qa/following-scans/qa-project-overview";
import { QaSettingsDialog } from "@/packages/qa/setting-checks/qa-settings-dialog";
import { QaScanPicker } from "@/packages/qa/following-scans/qa-scan-picker";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

const PAGE_SIZE = 100;
/** How often a running scan is read without live sync. */
const SCAN_POLL_MS = 2000;
/**
 * A scan can work on one page of strings for a while. Live sync is silent then, so read now and
 * then whether the scan is still at it, before the page would call it stuck.
 */
const LIVE_SCAN_CHECK_MS = QA_SCAN_STALL_MS / 2;
const isScanRunning = (report: { status: string }) =>
  report.status === "running" || report.status === "queued";
type QaScanStartErrorCode = "qa_scan_in_progress" | "qa_scan_start_failed";

class QaScanStartError extends Error {
  constructor(readonly code: QaScanStartErrorCode) {
    super("Couldn't start QA scan");
    this.name = "QaScanStartError";
  }
}

export function QaProjectPageContent({
  organizationSlug,
  projectId,
  canPromoteFindings,
  canSendToIssueTracker,
}: {
  organizationSlug: string;
  projectId: string;
  canPromoteFindings: boolean;
  canSendToIssueTracker: boolean;
}) {
  return (
    <QaProjectUiStoreProvider organizationSlug={organizationSlug} projectId={projectId}>
      <QaProjectPageContentView
        canPromoteFindings={canPromoteFindings}
        canSendToIssueTracker={canSendToIssueTracker}
      />
    </QaProjectUiStoreProvider>
  );
}

const QaProjectPageContentView = observer(function QaProjectPageContentView({
  canPromoteFindings,
  canSendToIssueTracker,
}: {
  canPromoteFindings: boolean;
  canSendToIssueTracker: boolean;
}) {
  const intl = useIntl();
  const exportFailure = useFailureNotice();
  const stopFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const api = useMemo(() => createProjectQaReportClient(client), [client]);
  const pageStore = useQaProjectUiStore();
  const { workspaceFeatureFlags } = useAppShellStore();
  const organizationSlug = pageStore.organizationSlug;
  const projectId = pageStore.projectId;
  const locale = pageStore.locale;
  const checkType = pageStore.checkType;
  const severity = pageStore.severity;
  const status = pageStore.status;
  const search = pageStore.search.text;
  useKeptFilters("qa-findings", { locale, checkType, severity, status, search }, (kept) =>
    pageStore.restoreFilters(kept),
  );
  /** The last finding was just handled, and the list still says so. */
  const [keepsTable, setKeepsTable] = useState(false);
  const selectedRunId = pageStore.selectedRunId;
  const listKey = ["project-qa-reports", organizationSlug, projectId];
  const param = { organizationSlug, projectId };
  const [isLive, setIsLive] = useState(false);
  const list = useQuery({
    queryKey: listKey,
    queryFn: () => api.listReports({ param }),
    refetchInterval: (query) =>
      query.state.data?.reports.some(isScanRunning)
        ? livePollInterval(isLive, query, SCAN_POLL_MS) || LIVE_SCAN_CHECK_MS
        : false,
  });
  const reports = list.data?.reports ?? [];
  const report = reports.find((row) => row.id === selectedRunId) ?? reports[0];
  const isLatestReport = report?.id === reports[0]?.id;
  const lastSuccessfulFromList =
    isLatestReport && report?.status === "failed"
      ? reports.find((row) => row.status === "succeeded")
      : undefined;
  const lastSuccessful = useQuery({
    queryKey: [...listKey, "last-successful", report?.id],
    queryFn: () => api.getLastSuccessful({ param, beforeRunId: report!.id }),
    enabled: Boolean(report?.status === "failed" && isLatestReport && !lastSuccessfulFromList),
  });
  const lastSuccessfulReport =
    isLatestReport && report?.status === "failed"
      ? (lastSuccessfulFromList ?? lastSuccessful.data ?? null)
      : null;
  const runningScan = reports.find(isScanRunning);
  const running = runningScan !== undefined;
  useProjectStatusChanges({
    projectId,
    kind: "scans",
    ids: runningScan ? [runningScan.id] : [],
    enabled: running,
    onChange: () => void queryClient.invalidateQueries({ queryKey: listKey, exact: true }),
    onLive: setIsLive,
  });
  const latestRevision = reports[0] ? `${reports[0].id}:${reports[0].status}` : null;
  useEffect(() => {
    if (!latestRevision) return;
    void queryClient.invalidateQueries({ queryKey: workspaceQaReportsQueryKey(organizationSlug) });
  }, [latestRevision, organizationSlug, queryClient]);
  const settings = list.data?.settings;
  // A change of one check saves them all, so it must not start from an earlier visit's checks.
  const isSettingsOld = useIsUnconfirmed(listKey);
  // A link from a finding on the workspace page opens the settings at its check.
  const requestedCheck = useSearchParams().get("settings");
  useEffect(() => {
    if (requestedCheck) pageStore.settings.open(requestedCheck);
  }, [requestedCheck, pageStore]);
  const detail = useInfiniteQuery({
    // A changed run state creates a fresh result query, including the final
    // transition to succeeded. Never leave a cached running snapshot visible.
    queryKey: [
      ...listKey,
      report?.id,
      report?.status,
      report?.completedAt,
      locale,
      checkType,
      severity,
      status,
      search,
    ],
    enabled: Boolean(report && report.status === "succeeded"),
    initialPageParam: 0,
    // A filter keeps the old rows, dimmed, until the new ones arrive, so the page doesn't flash.
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      api.getRun({
        param: { ...param, runId: report!.id },
        query: {
          locale: locale === QA_FILTER_ALL ? undefined : locale,
          checkType: checkType === QA_FILTER_ALL ? undefined : checkType,
          severity: severity === QA_FILTER_ALL ? undefined : severity,
          status,
          search,
          limit: String(PAGE_SIZE),
          offset: String(pageParam),
        },
      }),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.findings.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const findings = detail.data?.pages.flatMap((page) => page.findings) ?? [];
  const [exportProgress, setExportProgress] = useState<QaExportProgress | null>(null);
  const exportScorecard = useMutation({
    onMutate: () => {
      exportFailure.clear();
      setExportProgress(null);
    },
    mutationFn: async ({ target, format }: { target: ProjectQaReport; format: QaExportFormat }) => {
      const all: ProjectQaFinding[] = [];
      let total = 0;
      do {
        const page = await api.getRun({
          param: { ...param, runId: target.id },
          query: { status: "all", limit: String(QA_EXPORT_PAGE_SIZE), offset: String(all.length) },
        });
        total = page.total;
        all.push(...page.findings);
        const exported = Math.min(total, QA_SCORECARD_MAX_FINDINGS);
        setExportProgress({ completed: Math.min(all.length, exported), total: exported });
        if (page.findings.length === 0) break;
      } while (all.length < total && all.length < QA_SCORECARD_MAX_FINDINGS);
      const input = {
        projectName: projectId,
        report: target,
        findings: all.slice(0, QA_SCORECARD_MAX_FINDINGS),
        truncated: total > QA_SCORECARD_MAX_FINDINGS,
      };
      const blob =
        format === "xlsx"
          ? new Blob([await buildQaScorecardXlsx(input)], { type: QA_EXPORT_XLSX_CONTENT_TYPE })
          : new Blob([buildQaScorecardCsv(input)], { type: QA_EXPORT_CSV_CONTENT_TYPE });
      triggerQaExportDownload(blob, qaScorecardFilename({ ...input, format }));
    },
    onError: () => exportFailure.show(intl.formatMessage(messages.scorecardExportFailed)),
  });
  const start = useMutation({
    mutationFn: async () => {
      const response = await api.startScan({ param });
      if (!response.ok) {
        throw new QaScanStartError(
          response.status === 409 ? "qa_scan_in_progress" : "qa_scan_start_failed",
        );
      }
      return response.json();
    },
    onSuccess: async () => {
      pageStore.resetAfterScanStart();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listKey }),
        queryClient.invalidateQueries({ queryKey: workspaceQaReportsQueryKey(organizationSlug) }),
      ]);
    },
    onError: async (error) => {
      if (error instanceof QaScanStartError && error.code === "qa_scan_in_progress") {
        await queryClient.invalidateQueries({ queryKey: listKey });
      }
    },
  });
  const stop = useMutation({
    onMutate: stopFailure.clear,
    mutationFn: async (runId: string) => {
      const response = await api.stopScan({ param: { ...param, runId } });
      // 409 means the scan already finished or stopped; the refreshed list shows which.
      if (!response.ok && response.status !== 409) {
        throw new Error("Couldn't stop QA scan");
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listKey }),
        queryClient.invalidateQueries({ queryKey: workspaceQaReportsQueryKey(organizationSlug) }),
      ]);
    },
    onError: () => {
      stopFailure.show(intl.formatMessage(qaScanMessages.stopScanError));
    },
  });
  const settingsMark = useDoneMark();
  const settingsMutation = useMutation({
    mutationFn: (json: ProjectQaSettingsUpdate) => api.updateSettings({ param, json }),
    onSuccess: async () => {
      pageStore.settings.close();
      settingsMark.show(intl.formatMessage(doneMarkMessages.saved));
      await queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
  const canReview =
    canPromoteFindings &&
    report?.status === "succeeded" &&
    report.id === reports.find((row) => row.status === "succeeded")?.id;
  const filtered = pageStore.isFiltered;
  const unsupported =
    list.error instanceof GoSvcClientError && list.error.code === "qa_scan_not_supported";
  const viewingOlderScan = Boolean(report && reports[0] && report.id !== reports[0].id);
  const isClean = report?.findingCount === 0 && !filtered && !viewingOlderScan;
  return (
    <ProjectPageShell data-testid="page-project-qa">
      <PageHeader
        titleVisibility="visible"
        icon={QaIcon}
        title={intl.formatMessage(messages.title)}
        description={intl.formatMessage(messages.pageDescription)}
        controls={
          list.isSuccess ? (
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              <QaScanPicker
                reports={reports}
                selectedId={report?.id}
                onSelect={(runId) => pageStore.selectRun(runId, reports[0]?.id)}
              />
              {report?.status === "succeeded" ? (
                <QaExportMenu
                  label={intl.formatMessage(messages.exportScorecard)}
                  exportingLabel={intl.formatMessage(messages.exportingScorecard)}
                  isExporting={exportScorecard.isPending}
                  progress={exportProgress}
                  onExport={(format) => exportScorecard.mutate({ target: report, format })}
                />
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  settingsMutation.reset();
                  pageStore.settings.open();
                }}
              >
                <GearIcon data-icon="inline-start" />
                {intl.formatMessage(messages.openSettings)}
              </Button>
              {settingsMark.markAt()}
            </Row>
          ) : null
        }
        actions={
          // A project without a scan has this button in its notice below.
          list.isSuccess && settings?.canRun && report ? (
            <Button
              size="sm"
              variant={report.status === "succeeded" ? "outline" : "default"}
              pending={running || start.isPending}
              pendingLabel={intl.formatMessage(messages.running)}
              onClick={() => start.mutate()}
            >
              {intl.formatMessage(messages.run)}
            </Button>
          ) : null
        }
      />
      {list.isPending ? (
        <Skeleton
          role="status"
          height={24}
          width="full"
          aria-label={intl.formatMessage(m.loading)}
        />
      ) : null}
      {list.isError ? (
        <LoadError
          size="compact"
          title={intl.formatMessage(unsupported ? messages.unsupported : m.loadError)}
          onRetry={
            unsupported
              ? undefined
              : () => {
                  void list.refetch();
                }
          }
        />
      ) : null}
      {exportFailure.notice}
      {start.error instanceof QaScanStartError && start.error.code === "qa_scan_in_progress" ? (
        <QaNotice message={intl.formatMessage(messages.runInProgress)} />
      ) : start.isError ? (
        <FailureNotice
          title={intl.formatMessage(messages.runError)}
          action={
            <Button variant="outline" size="sm" onClick={() => start.mutate()}>
              {intl.formatMessage(qaScanMessages.retry)}
            </Button>
          }
        />
      ) : null}
      {viewingOlderScan && report ? (
        <Alert announce="static" intent="warning">
          <ClockCounterClockwiseIcon />
          <AlertDescription layout="row">
            <Text tagName="span" size="inherit">
              {intl.formatMessage(messages.olderScanBanner, {
                date: formatTimestamp(report.completedAt ?? report.createdAt, intl),
              })}
            </Text>
            <Button variant="outline" size="sm" onClick={() => pageStore.selectLatestRun()}>
              {intl.formatMessage(qaScanMessages.latest)}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {list.isSuccess && report?.status === "succeeded" ? (
        <QaProjectOverview
          report={report}
          reports={reports}
          cadence={settings?.cadence}
          backdrop={<QaOverviewBackdrop />}
        />
      ) : null}
      {list.isSuccess ? (
        <Rows tagName="section" spacing="3u">
          {report?.status === "succeeded" ? null : (
            <QaRunStatus
              report={report}
              onRetry={settings?.canRun && !running ? () => start.mutate() : undefined}
              isRetrying={start.isPending}
              onStop={
                settings?.canRun && report && ["running", "queued"].includes(report.status)
                  ? () => stop.mutate(report.id)
                  : undefined
              }
              isStopping={stop.isPending}
              lastSuccessfulAt={lastSuccessfulReport?.completedAt}
              lastSuccessfulAction={
                lastSuccessfulReport ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => pageStore.selectRun(lastSuccessfulReport.id, reports[0]?.id)}
                  >
                    {intl.formatMessage(messages.viewLastCompleted)}
                  </Button>
                ) : null
              }
            />
          )}
          {stopFailure.notice}
          {report?.status === "succeeded" ? (
            <>
              <QaRunStatus report={report} />
              <Grid columns={{ base: 1, large: ["14rem", "fill"] }} spacing="3u" alignY="start">
                <QaProjectBreakdown
                  report={report}
                  locale={locale}
                  checkType={checkType}
                  severity={severity}
                  onFilter={(key, value) => pageStore.setFilter(key, value)}
                />
                <Rows spacing="1.5u" minWidth="0">
                  <QaFindingFilterBar
                    values={{ locale, checkType, severity, status }}
                    search={pageStore.search}
                    isSearching={detail.isPlaceholderData}
                    locales={qaBreakdownCounts(report.summary.byLocale).map(([value, count]) => ({
                      value,
                      label: formatLocaleOptionLabel(intl, value),
                      count,
                    }))}
                    checks={qaBreakdownCounts(report.summary.byCheckType).map(([value, count]) => ({
                      value,
                      label: qaCheckLabel(value, intl),
                      count,
                    }))}
                    total={detail.data?.pages[0]?.total}
                    onChange={(key, value) => {
                      if (key !== "projectId") pageStore.setFilter(key, value);
                    }}
                    onClear={() => pageStore.clearFindingFilters()}
                  />
                  {detail.isPending ? <QaFindingsSkeleton /> : null}
                  {detail.isError ? (
                    <LoadError
                      size="compact"
                      title={intl.formatMessage(m.loadError)}
                      onRetry={() => {
                        void detail.refetch();
                      }}
                    />
                  ) : null}
                  {detail.isSuccess && findings.length === 0 && !keepsTable && isClean ? (
                    <QaCleanScan />
                  ) : detail.isSuccess && findings.length === 0 && !keepsTable ? (
                    filtered || report.findingCount > 0 ? (
                      <NothingFound
                        things="findings"
                        frame="dashed"
                        query={pageStore.search.text}
                        isFiltered={pageStore.hasFilters}
                        onClearSearch={() => pageStore.search.clear()}
                        onClearFilters={() => pageStore.clearFindingFilters({ keepSearch: true })}
                      />
                    ) : (
                      <QaNoFindings message={intl.formatMessage(m.clean)} />
                    )
                  ) : null}
                  {findings.length || keepsTable ? (
                    <Box entrance="fade" pending={detail.isPlaceholderData}>
                      <SearchMatchProvider matcher={phraseMatcher(search)}>
                        <WorkspaceQaFindingsTable
                          showsOpenOnly={status === "open"}
                          onKeepOpen={setKeepsTable}
                          key={`${report.id}-${locale}-${checkType}-${severity}-${status}-${search}`}
                          organizationSlug={organizationSlug}
                          projectId={projectId}
                          findings={findings}
                          isFiltered={filtered}
                          total={detail.data?.pages[0]?.total ?? 0}
                          shownCount={findings.length}
                          canPromote={canReview}
                          canSendToIssueTracker={canSendToIssueTracker}
                          promoteScope="project"
                          onOpenCheckSetting={(check) => pageStore.settings.open(check)}
                          hasMore={detail.hasNextPage}
                          isLoadingMore={detail.isFetchingNextPage}
                          onLoadMore={() => {
                            void detail.fetchNextPage();
                          }}
                        />
                      </SearchMatchProvider>
                    </Box>
                  ) : null}
                  <Text size="xsmall" tone="subtle">
                    {intl.formatMessage(m.snapshot)}
                  </Text>
                </Rows>
              </Grid>
            </>
          ) : null}
        </Rows>
      ) : null}
      <QaSettingsDialog
        store={pageStore.settings}
        hasGuidelineCheck={workspaceFeatureFlags.knowledge}
        settings={settings && isSettingsOld ? { ...settings, canManageSchedule: false } : settings}
        findingsByCheck={report?.status === "succeeded" ? report.summary.byCheckType : undefined}
        isSaving={settingsMutation.isPending}
        isError={settingsMutation.isError}
        onSave={(json) => settingsMutation.mutate(json)}
      />
    </ProjectPageShell>
  );
});
