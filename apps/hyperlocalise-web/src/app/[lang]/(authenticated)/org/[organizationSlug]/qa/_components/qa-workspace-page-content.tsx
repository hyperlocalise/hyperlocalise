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
import Link from "next/link";
import { useMemo, useState } from "react";
import { observer } from "mobx-react-lite";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";
import { LoadError } from "@/components/ui/load-error";
import { triggerQaExportDownload, type QaExportProgress } from "@/components/qa/qa-export-menu";
import { QaFindingsTable } from "@/components/qa/qa-findings-table";
import { QaFindingFilterBar } from "@/components/qa/qa-filter";
import { QaRunStatus } from "@/components/qa/qa-status";
import { qaMessages as m } from "@/components/qa/qa.messages";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { QaCleanScan } from "@/components/qa/qa-clean-scan";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { createWorkspaceQaReportClient, type WorkspaceQaFinding } from "@/lib/qa/qa-report-client";
import {
  buildWorkspaceQaCsv,
  buildWorkspaceQaXlsx,
  QA_EXPORT_CSV_CONTENT_TYPE,
  QA_EXPORT_XLSX_CONTENT_TYPE,
  QA_EXPORT_PAGE_SIZE,
  QA_SCORECARD_MAX_FINDINGS,
  workspaceQaFilename,
  type QaExportFormat,
} from "@/lib/qa/qa-scorecard";
import { useWorkspaceQaReports } from "@/lib/qa/use-workspace-qa-reports";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { QA_FILTER_ALL } from "@/components/qa/qa-filters-store";
import {
  QaWorkspaceUiStoreProvider,
  useQaWorkspaceUiStore,
} from "../store/qa-workspace-store-context";
import { qaWorkspaceMessages as messages } from "../qa-workspace.messages";
import { QaWorkspaceOverview } from "./qa-workspace-overview";
import { summarizeWorkspaceQa } from "./qa-workspace-summary";

export function QaWorkspacePageContent({
  organizationSlug,
  canPromoteFindings,
  canSendToLinear,
}: {
  organizationSlug: string;
  canPromoteFindings: boolean;
  canSendToLinear: boolean;
}) {
  return (
    <QaWorkspaceUiStoreProvider organizationSlug={organizationSlug}>
      <QaWorkspacePageContentView
        canPromoteFindings={canPromoteFindings}
        canSendToLinear={canSendToLinear}
      />
    </QaWorkspaceUiStoreProvider>
  );
}

const QaWorkspacePageContentView = observer(function QaWorkspacePageContentView({
  canPromoteFindings,
  canSendToLinear,
}: {
  canPromoteFindings: boolean;
  canSendToLinear: boolean;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const api = useMemo(() => createWorkspaceQaReportClient(client), [client]);
  const pageStore = useQaWorkspaceUiStore();
  const organizationSlug = pageStore.organizationSlug;
  const locale = pageStore.locale;
  const checkType = pageStore.checkType;
  const projectId = pageStore.projectId;
  const severity = pageStore.severity;
  const status = pageStore.status;
  const tab = pageStore.tab;
  const filtered = pageStore.isFiltered;
  const reportsQuery = useWorkspaceQaReports(organizationSlug, { staleTime: 0 });
  const reports = reportsQuery.data?.reports ?? [];
  const summary = summarizeWorkspaceQa(reports);
  const reportsByProject = new Map(reports.map((row) => [row.projectId, row]));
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
    ],
    enabled: reportsQuery.isSuccess,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api.listFindings({
        param: { organizationSlug },
        query: {
          locale: locale === QA_FILTER_ALL ? undefined : locale,
          checkType: checkType === QA_FILTER_ALL ? undefined : checkType,
          projectId: projectId === QA_FILTER_ALL ? undefined : projectId,
          severity: severity === QA_FILTER_ALL ? undefined : severity,
          status,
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
    onError: () => toast.error(intl.formatMessage(messages.findingsExportFailed)),
  });
  // Without one, an empty findings list means nothing was checked, not that nothing is wrong.
  const hasCompletedScan = reports.some((row) => Boolean(row.lastSuccessfulAt));
  // "All clear" needs every project checked: one that failed or was never scanned may hide issues.
  const isClean =
    !filtered && reports.length > 0 && reports.every((row) => row.report?.status === "succeeded");
  const locales = [
    ...new Set(reports.flatMap((row) => Object.keys(row.report?.summary.byLocale ?? {}))),
  ].sort();
  return (
    <PageShell data-testid="page-qa">
      <PageHeader title={intl.formatMessage(messages.title)} />
      <p className="max-w-3xl text-sm text-muted-foreground">
        {intl.formatMessage(m.workspaceHelp)}
      </p>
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
          onSelectProject={(value) => showFindingsFor({ projectId: value })}
          onSelectLocale={(value) => showFindingsFor({ locale: value })}
          onSelectCheck={(value) => showFindingsFor({ checkType: value })}
          onExport={
            !reportsQuery.isPending && hasCompletedScan
              ? (format) => exportFindings.mutate(format)
              : undefined
          }
          isExporting={exportFindings.isPending}
          exportProgress={exportProgress}
        />
      ) : null}
      {failedReports.length ? (
        <section
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive-border bg-destructive-muted p-4"
        >
          <Rows spacing="0.5u">
            <Title tagName="h2" wrapStyle="balance" size="xxsmall" tone="critical">
              {intl.formatMessage(messages.failedProjects, { count: failedReports.length })}
            </Title>
            <p className="max-w-prose text-pretty text-sm text-muted-foreground">
              {intl.formatMessage(messages.failedProjectsHelp)}
            </p>
          </Rows>
          <Button variant="outline" size="sm" onClick={() => pageStore.setTab("projects")}>
            {intl.formatMessage(messages.reviewProjects)}
          </Button>
        </section>
      ) : null}
      <Tabs
        value={tab}
        onValueChange={(value) => pageStore.setTab(String(value))}
        className="gap-6"
      >
        <TabsList variant="line">
          <TabsTrigger value="findings">{intl.formatMessage(m.findings)}</TabsTrigger>
          <TabsTrigger value="projects">{intl.formatMessage(m.projects)}</TabsTrigger>
        </TabsList>
        <TabsContent value="findings" className="flex flex-col gap-5">
          <QaFindingFilterBar
            values={{ projectId, locale, checkType, severity, status }}
            projects={reports.map((row) => ({ value: row.projectId, label: row.projectName }))}
            locales={locales}
            total={findingsQuery.data?.pages[0]?.total}
            isFiltered={filtered}
            onChange={(key, value) => pageStore.setFilter(key, value)}
            onClear={() => pageStore.clearFilters()}
          />
          {selectedReport?.report?.status === "failed" ? (
            <Text wrapStyle="pretty" size="small" tone="subtle">
              {selectedReport.lastSuccessfulAt
                ? `${intl.formatMessage(messages.selectedProjectFailed)} ${intl.formatMessage(
                    m.lastCompleted,
                    {
                      date: intl.formatDate(selectedReport.lastSuccessfulAt, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }),
                    },
                  )}`
                : intl.formatMessage(m.failedNoResults)}
            </Text>
          ) : null}
          {findingsQuery.isPending && reportsQuery.isSuccess ? (
            <Skeleton
              role="status"
              height={40}
              width="full"
              aria-label={intl.formatMessage(m.loading)}
            />
          ) : null}
          {findingsQuery.isError ? (
            <LoadError
              size="compact"
              title={intl.formatMessage(m.loadError)}
              onRetry={() => {
                void findingsQuery.refetch();
              }}
            />
          ) : null}
          {findingsQuery.isSuccess && !findings.length && isClean ? (
            <QaCleanScan />
          ) : findingsQuery.isSuccess && !findings.length && !selectedFailedWithoutResults ? (
            <Text size="small" tone="subtle">
              {intl.formatMessage(
                !hasCompletedScan ? messages.noCompletedScan : filtered ? m.noMatches : m.clean,
              )}
            </Text>
          ) : null}
          {findings.length ? (
            <QaFindingsTable
              key={`${projectId}-${locale}-${checkType}-${severity}-${status}`}
              organizationSlug={organizationSlug}
              findings={findings}
              total={findingsQuery.data?.pages[0]?.total ?? 0}
              shownCount={findings.length}
              canPromote={canPromoteFindings}
              canSendToLinear={canSendToLinear}
              promoteScope="workspace"
              lastCompletedByProject={lastCompletedByProject}
              hasMore={findingsQuery.hasNextPage}
              isLoadingMore={findingsQuery.isFetchingNextPage}
              onLoadMore={() => {
                void findingsQuery.fetchNextPage();
              }}
            />
          ) : null}
        </TabsContent>
        <TabsContent value="projects" className="flex flex-col gap-4">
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
            <div role="list" className="flex flex-col divide-y divide-border">
              <div
                aria-hidden
                className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_4.5rem_4.5rem_minmax(0,1.5fr)_auto] gap-4 pb-2 text-xs font-medium text-muted-foreground md:grid"
              >
                <span>{intl.formatMessage(m.projects)}</span>
                <span>{intl.formatMessage(messages.lastScanColumn)}</span>
                <Text tagName="span" alignment="end" size="inherit">
                  {intl.formatMessage(messages.errorsColumn)}
                </Text>
                <Text tagName="span" alignment="end" size="inherit">
                  {intl.formatMessage(messages.warningsColumn)}
                </Text>
                <span>{intl.formatMessage(m.status)}</span>
                <VisuallyHidden>{intl.formatMessage(messages.actionsColumn)}</VisuallyHidden>
              </div>
              {summary.projects.flatMap((project) => {
                const row = reportsByProject.get(project.projectId);
                if (!row) return [];
                const scanned = project.state === "scanned";
                return [
                  <div
                    role="listitem"
                    key={row.projectId}
                    className="grid grid-cols-2 items-center gap-x-4 gap-y-2 py-3 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_4.5rem_4.5rem_minmax(0,1.5fr)_auto]"
                  >
                    <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-2 md:col-span-1">
                      <h3 className="truncate font-medium">{row.projectName}</h3>
                      <Badge variant="outline">
                        {intl.formatMessage(
                          row.cadence === "daily" ? messages.daily : messages.manual,
                        )}
                      </Badge>
                    </div>
                    <Text tagName="span" tone="subtle" numeric="tabular" size="inherit">
                      {row.lastSuccessfulAt
                        ? intl.formatDate(row.lastSuccessfulAt, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : intl.formatMessage(messages.never)}
                    </Text>
                    <span
                      className={cn(
                        "tabular-nums md:text-end",
                        scanned && project.errors > 0 && "font-medium text-destructive",
                      )}
                    >
                      <span className="md:sr-only">
                        {intl.formatMessage(messages.errorsColumn)}{" "}
                      </span>
                      {scanned ? intl.formatNumber(project.errors) : "—"}
                    </span>
                    <span className="tabular-nums md:text-end">
                      <span className="md:sr-only">
                        {intl.formatMessage(messages.warningsColumn)}{" "}
                      </span>
                      {scanned ? intl.formatNumber(project.warnings) : "—"}
                    </span>
                    <div className="col-span-2 min-w-0 md:col-span-1">
                      {project.state === "failed" ? (
                        <QaRunStatus report={row.report ?? undefined} compact />
                      ) : (
                        <Badge variant={project.state === "scanned" ? "success" : "secondary"}>
                          {intl.formatMessage(
                            project.state === "scanned"
                              ? messages.statusScanned
                              : project.state === "running"
                                ? messages.statusRunning
                                : messages.statusNotScanned,
                          )}
                        </Badge>
                      )}
                    </div>
                    <div className="col-span-2 flex flex-wrap gap-2 md:col-span-1 md:justify-end">
                      {row.lastSuccessfulAt ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => showFindingsFor({ projectId: row.projectId })}
                        >
                          {intl.formatMessage(messages.viewFindings)}
                        </Button>
                      ) : null}
                      <Button
                        render={
                          <Link href={buildProjectPath(organizationSlug, row.projectId, "qa")} />
                        }
                        variant="outline"
                        size="sm"
                      >
                        {intl.formatMessage(
                          project.state === "not_scanned"
                            ? messages.openProjectToScan
                            : messages.openProject,
                        )}
                      </Button>
                    </div>
                  </div>,
                ];
              })}
            </div>
          ) : null}
        </TabsContent>
      </Tabs>
    </PageShell>
  );
});
