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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { QaIcon } from "@/components/ui/app-icons";
import Link from "next/link";
import { useMemo, useState } from "react";
import { observer } from "mobx-react-lite";
import { keepPreviousData, useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { LoadError } from "@/components/ui/load-error";
import {
  QaExportMenu,
  triggerQaExportDownload,
  type QaExportFormat,
  type QaExportProgress,
} from "@/packages/qa/reviewing-findings/qa-export-menu";
import {
  QaBreakdown,
  QaBreakdownRail,
  type QaBreakdownRow,
} from "@/packages/qa/reviewing-findings/qa-breakdown";
import {
  QaFindingsSkeleton,
  QaNoFindings,
} from "@/packages/qa/reviewing-findings/qa-findings-skeleton";
import { WorkspaceQaFindingsTable } from "@/components/qa/workspace-qa-findings-table";
import { QaOverviewBackdrop } from "@/components/qa/qa-overview-backdrop";
import { qaCheckLabel } from "@/packages/qa/setting-checks/qa-check-label";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { QaFindingFilterBar } from "@/packages/qa/reviewing-findings/qa-finding-filter-bar";
import { qaMessages as m } from "@/packages/qa/reviewing-findings/qa.messages";
import { qaCheckMessages } from "@/packages/qa/setting-checks/qa-check-label.messages";
import { qaScanMessages } from "@/packages/qa/following-scans/qa-scan.messages";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { QaCleanScan } from "@/packages/qa/reviewing-findings/qa-clean-scan";
import { Text } from "@/components/ui/typography";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { createWorkspaceQaReportClient } from "@/lib/qa/qa-report-client";
import type { WorkspaceQaFinding } from "@/packages/qa/reviewing-findings/qa-finding";
import {
  buildWorkspaceQaCsv,
  buildWorkspaceQaXlsx,
  QA_EXPORT_CSV_CONTENT_TYPE,
  QA_EXPORT_XLSX_CONTENT_TYPE,
  QA_EXPORT_PAGE_SIZE,
  QA_SCORECARD_MAX_FINDINGS,
  workspaceQaFilename,
} from "@/lib/qa/qa-scorecard";
import { useWorkspaceQaReports } from "@/lib/qa/use-workspace-qa-reports";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { phraseMatcher } from "@/components/ui/search-match-ranges";
import { QA_FILTER_ALL } from "@/packages/qa/reviewing-findings/qa-filters-store";
import {
  QaWorkspaceUiStoreProvider,
  useQaWorkspaceUiStore,
} from "../store/qa-workspace-store-context";
import { qaWorkspaceMessages as messages } from "../qa-workspace.messages";
import { QaProjectsTable } from "@/packages/qa/following-scans/qa-projects-table";
import { QaWorkspaceOverview } from "@/packages/qa/following-scans/qa-workspace-overview";
import { summarizeWorkspaceQa } from "@/packages/qa/following-scans/qa-workspace-summary";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

export function QaWorkspacePageContent({
  organizationSlug,
  canPromoteFindings,
  canSendToIssueTracker,
}: {
  organizationSlug: string;
  canPromoteFindings: boolean;
  canSendToIssueTracker: boolean;
}) {
  return (
    <QaWorkspaceUiStoreProvider organizationSlug={organizationSlug}>
      <QaWorkspacePageContentView
        canPromoteFindings={canPromoteFindings}
        canSendToIssueTracker={canSendToIssueTracker}
      />
    </QaWorkspaceUiStoreProvider>
  );
}

const QaWorkspacePageContentView = observer(function QaWorkspacePageContentView({
  canPromoteFindings,
  canSendToIssueTracker,
}: {
  canPromoteFindings: boolean;
  canSendToIssueTracker: boolean;
}) {
  const intl = useIntl();
  const exportFailure = useFailureNotice();
  const { client } = useGoSvcClient();
  const api = useMemo(() => createWorkspaceQaReportClient(client), [client]);
  const pageStore = useQaWorkspaceUiStore();
  const organizationSlug = pageStore.organizationSlug;
  const locale = pageStore.locale;
  const checkType = pageStore.checkType;
  const projectId = pageStore.projectId;
  const severity = pageStore.severity;
  const status = pageStore.status;
  const search = pageStore.search.text;
  /** The last finding was just handled, and the list still says so. */
  const [keepsTable, setKeepsTable] = useState(false);
  const tab = pageStore.tab;
  useKeptFilters(
    "qa-findings",
    { locale, checkType, severity, status, projectId, tab, search },
    (kept) => pageStore.restoreFilters(kept),
  );
  const filtered = pageStore.isFiltered;
  const reportsQuery = useWorkspaceQaReports(organizationSlug, { staleTime: 0 });
  const reports = reportsQuery.data?.reports ?? [];
  const summary = summarizeWorkspaceQa(reports);
  const showFindingsFor = (filter: { projectId?: string; locale?: string; checkType?: string }) => {
    pageStore.showFindingsFor(filter);
  };
  const failedReports = reports.filter((row) => row.report?.status === "failed");
  const selectedReport = reports.find((row) => row.projectId === projectId);
  const selectedFailedWithoutResults =
    selectedReport?.report?.status === "failed" && !selectedReport.lastSuccessfulAt;
  const lastCompletedByProject = Object.fromEntries(
    reports.map((row) => [row.projectId, row.lastSuccessfulAt]),
  );
  const revision = reports
    .map(
      (row) =>
        `${row.projectId}:${row.report?.id}:${row.report?.status}:${row.report?.completedAt}`,
    )
    .join("|");
  const findingsQuery = useInfiniteQuery({
    queryKey: [
      "workspace-qa-findings",
      organizationSlug,
      revision,
      locale,
      checkType,
      projectId,
      severity,
      status,
      search,
    ],
    enabled: reportsQuery.isSuccess,
    initialPageParam: 0,
    // A filter keeps the old rows, dimmed, until the new ones arrive, so the page doesn't flash.
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      api.listFindings({
        param: { organizationSlug },
        query: {
          locale: locale === QA_FILTER_ALL ? undefined : locale,
          checkType: checkType === QA_FILTER_ALL ? undefined : checkType,
          projectId: projectId === QA_FILTER_ALL ? undefined : projectId,
          severity: severity === QA_FILTER_ALL ? undefined : severity,
          status,
          search,
          limit: "50",
          offset: String(pageParam),
        },
      }),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.findings.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const findings = findingsQuery.data?.pages.flatMap((page) => page.findings) ?? [];
  const [exportProgress, setExportProgress] = useState<QaExportProgress | null>(null);
  const exportFindings = useMutation({
    onMutate: () => setExportProgress(null),
    mutationFn: async (format: QaExportFormat) => {
      const all: WorkspaceQaFinding[] = [];
      let total = 0;
      do {
        const page = await api.listFindings({
          param: { organizationSlug },
          query: { status: "all", limit: String(QA_EXPORT_PAGE_SIZE), offset: String(all.length) },
        });
        total = page.total;
        all.push(...page.findings);
        const exported = Math.min(total, QA_SCORECARD_MAX_FINDINGS);
        setExportProgress({ completed: Math.min(all.length, exported), total: exported });
        if (page.findings.length === 0) break;
      } while (all.length < total && all.length < QA_SCORECARD_MAX_FINDINGS);
      const exportedAt = new Date().toISOString();
      const input = {
        organizationSlug,
        reports,
        findings: all.slice(0, QA_SCORECARD_MAX_FINDINGS),
        truncated: total > QA_SCORECARD_MAX_FINDINGS,
        exportedAt,
      };
      const blob =
        format === "xlsx"
          ? new Blob([await buildWorkspaceQaXlsx(input)], { type: QA_EXPORT_XLSX_CONTENT_TYPE })
          : new Blob([buildWorkspaceQaCsv(input)], { type: QA_EXPORT_CSV_CONTENT_TYPE });
      triggerQaExportDownload(blob, workspaceQaFilename({ organizationSlug, exportedAt, format }));
    },
    onError: () => exportFailure.show(intl.formatMessage(messages.findingsExportFailed)),
  });
  // Without one, an empty findings list means nothing was checked, not that nothing is wrong.
  const hasCompletedScan = reports.some((row) => Boolean(row.lastSuccessfulAt));
  // "All clear" needs every project checked: one that failed or was never scanned may hide issues.
  const isClean =
    !filtered && reports.length > 0 && reports.every((row) => row.report?.status === "succeeded");
  const checkRows = summary.checks.map((row) => ({
    id: row.value,
    label: qaCheckLabel(row.value, intl),
    count: row.findings,
  }));
  const localeRows = summary.locales.map((row) => ({
    id: row.value,
    label: formatLocaleDisplayName(intl, row.value),
    code: row.value,
    count: row.findings,
  }));
  const projectRows = summary.projects
    .filter((project) => project.errors + project.warnings > 0)
    .map((project) => ({
      id: project.projectId,
      label: project.projectName,
      count: project.errors + project.warnings,
      severity: { errors: project.errors, warnings: project.warnings },
    }))
    .toSorted((a, b) => b.count - a.count);
  const toOption = (row: QaBreakdownRow) => ({
    value: row.id,
    label: row.code ? `${row.label} (${row.code})` : row.label,
    count: row.count,
  });
  const toggleFilter = (key: "severity" | "projectId" | "locale" | "checkType", value: string) =>
    pageStore.setFilter(key, pageStore[key] === value ? QA_FILTER_ALL : value);
  return (
    <PageShell data-testid="page-qa">
      <PageHeader
        titleVisibility="visible"
        icon={QaIcon}
        title={intl.formatMessage(messages.title)}
        description={intl.formatMessage(messages.pageDescription)}
        actions={
          !reportsQuery.isPending && hasCompletedScan ? (
            <QaExportMenu
              label={intl.formatMessage(messages.exportFindings)}
              exportingLabel={intl.formatMessage(messages.exportingFindings)}
              isExporting={exportFindings.isPending}
              progress={exportProgress}
              onExport={(format) => exportFindings.mutate(format)}
            />
          ) : undefined
        }
      />
      {exportFailure.notice}
      {reportsQuery.isError ? (
        <LoadError
          size="compact"
          title={intl.formatMessage(m.loadError)}
          onRetry={() => {
            void reportsQuery.refetch();
          }}
        />
      ) : null}
      {reportsQuery.isPending || reports.length ? (
        <QaWorkspaceOverview
          summary={summary}
          isLoading={reportsQuery.isPending}
          backdrop={<QaOverviewBackdrop />}
        />
      ) : null}
      {failedReports.length ? (
        <Alert announce="urgent" intent="destructive">
          <WarningCircleIcon weight="fill" />
          <AlertDescription layout="row">
            <Rows spacing="0.25u">
              <Text tagName="span" size="small" weight="medium" tone="critical">
                {intl.formatMessage(messages.failedProjects, { count: failedReports.length })}
              </Text>
              <Text tagName="span" size="small" tone="content">
                {intl.formatMessage(messages.failedProjectsHelp)}
              </Text>
            </Rows>
            <Button variant="outline" size="sm" onClick={() => pageStore.setTab("projects")}>
              {intl.formatMessage(messages.reviewProjects)}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <Tabs value={tab} onValueChange={(value) => pageStore.setTab(String(value))} spacing="3u">
        <TabsList variant="line">
          <TabsTrigger value="findings">{intl.formatMessage(m.findings)}</TabsTrigger>
          <TabsTrigger value="projects">{intl.formatMessage(m.projects)}</TabsTrigger>
        </TabsList>
        <TabsContent value="findings" spacing="3u">
          <Grid columns={{ base: 1, large: ["14rem", "fill"] }} spacing="3u" alignY="start">
            <QaBreakdownRail note={checkRows.length > 0}>
              <QaBreakdown
                title={intl.formatMessage(m.severity)}
                rows={[
                  {
                    id: "error",
                    label: intl.formatMessage(m.errorsFilter),
                    count: summary.errors,
                    tone: "critical" as const,
                  },
                  {
                    id: "warning",
                    label: intl.formatMessage(m.warningsFilter),
                    count: summary.warnings,
                    tone: "warning" as const,
                  },
                ].filter((row) => row.count > 0)}
                selectedId={severity}
                onSelect={(id) => toggleFilter("severity", id)}
              />
              <QaBreakdown
                title={intl.formatMessage(qaCheckMessages.check)}
                rows={checkRows}
                selectedId={checkType}
                onSelect={(id) => toggleFilter("checkType", id)}
              />
              <QaBreakdown
                title={intl.formatMessage(m.language)}
                rows={localeRows}
                selectedId={locale}
                onSelect={(id) => toggleFilter("locale", id)}
              />
              <QaBreakdown
                title={intl.formatMessage(m.projects)}
                rows={projectRows}
                selectedId={projectId}
                onSelect={(id) => toggleFilter("projectId", id)}
              />
            </QaBreakdownRail>
            <Rows spacing="1.5u" minWidth="0">
              <QaFindingFilterBar
                values={{ projectId, locale, checkType, severity, status }}
                search={pageStore.search}
                isSearching={findingsQuery.isPlaceholderData}
                projects={summary.projects.map((project) => ({
                  value: project.projectId,
                  label: project.projectName,
                  count:
                    project.state === "scanned" ? project.errors + project.warnings : undefined,
                }))}
                locales={localeRows.map(toOption)}
                checks={checkRows.map(toOption)}
                total={findingsQuery.data?.pages[0]?.total}
                onChange={(key, value) => pageStore.setFilter(key, value)}
                onClear={() => pageStore.clearFilters()}
              />
              {selectedReport?.report?.status === "failed" ? (
                <Text wrapStyle="pretty" size="small" tone="subtle">
                  {selectedReport.lastSuccessfulAt
                    ? `${intl.formatMessage(messages.selectedProjectFailed)} ${intl.formatMessage(
                        qaScanMessages.lastCompleted,
                        {
                          date: formatTimestamp(selectedReport.lastSuccessfulAt, intl),
                        },
                      )}`
                    : intl.formatMessage(qaScanMessages.failedNoResults)}
                </Text>
              ) : null}
              {findingsQuery.isPending && reportsQuery.isSuccess ? <QaFindingsSkeleton /> : null}
              {findingsQuery.isError ? (
                <LoadError
                  size="compact"
                  title={intl.formatMessage(m.loadError)}
                  onRetry={() => {
                    void findingsQuery.refetch();
                  }}
                />
              ) : null}
              {findingsQuery.isSuccess && !findings.length && !keepsTable && isClean ? (
                <QaCleanScan />
              ) : findingsQuery.isSuccess &&
                !findings.length &&
                !keepsTable &&
                !selectedFailedWithoutResults ? (
                hasCompletedScan && filtered ? (
                  <NothingFound
                    things="findings"
                    frame="dashed"
                    query={pageStore.search.text}
                    isFiltered={pageStore.hasFilters}
                    onClearSearch={() => pageStore.search.clear()}
                    onClearFilters={() => pageStore.clearFilters({ keepSearch: true })}
                  />
                ) : (
                  <QaNoFindings
                    message={intl.formatMessage(
                      hasCompletedScan ? m.clean : messages.noCompletedScan,
                    )}
                  />
                )
              ) : null}
              {findings.length || keepsTable ? (
                <Box entrance="fade" pending={findingsQuery.isPlaceholderData}>
                  <SearchMatchProvider matcher={phraseMatcher(search)}>
                    <WorkspaceQaFindingsTable
                      showsOpenOnly={status === "open"}
                      onKeepOpen={setKeepsTable}
                      key={`${projectId}-${locale}-${checkType}-${severity}-${status}-${search}`}
                      organizationSlug={organizationSlug}
                      findings={findings}
                      isFiltered={filtered}
                      total={findingsQuery.data?.pages[0]?.total ?? 0}
                      shownCount={findings.length}
                      canPromote={canPromoteFindings}
                      canSendToIssueTracker={canSendToIssueTracker}
                      promoteScope="workspace"
                      lastCompletedByProject={lastCompletedByProject}
                      hasMore={findingsQuery.hasNextPage}
                      isLoadingMore={findingsQuery.isFetchingNextPage}
                      onLoadMore={() => {
                        void findingsQuery.fetchNextPage();
                      }}
                    />
                  </SearchMatchProvider>
                </Box>
              ) : null}
            </Rows>
          </Grid>
        </TabsContent>
        <TabsContent value="projects" spacing="2u">
          {reportsQuery.isSuccess && !reports.length ? (
            <Empty frame="dashed">
              <EmptyHeader>
                <EmptyScene scene="languages" />
                <EmptyTitle>{intl.formatMessage(messages.empty)}</EmptyTitle>
                <EmptyDescription>{intl.formatMessage(messages.emptyDescription)}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
          {summary.projects.length ? (
            <QaProjectsTable
              projects={summary.projects}
              reports={reports}
              onShowFindings={(id) => showFindingsFor({ projectId: id })}
              renderProjectLink={(id) => (
                <Link href={buildProjectPath(organizationSlug, id, "qa")} />
              )}
              renderSettingsLink={(id) => (
                <Link href={`${buildProjectPath(organizationSlug, id, "qa")}?settings=all`} />
              )}
            />
          ) : null}
        </TabsContent>
      </Tabs>
    </PageShell>
  );
});
