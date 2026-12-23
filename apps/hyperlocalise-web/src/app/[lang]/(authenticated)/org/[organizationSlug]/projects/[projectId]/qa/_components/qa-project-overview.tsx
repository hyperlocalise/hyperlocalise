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
import { Stat, StatGroup } from "@/components/ui/stat";
import { useIntl } from "react-intl";

import { QaExportMenu, type QaExportProgress } from "@/components/qa/qa-export-menu";
import { qaCheckLabel } from "@/components/qa/qa-findings-table";
import {
  QA_OVERVIEW_MAX_CHART_ROWS,
  QaBarChartCard,
  qaCountChange,
  QaOverviewTray,
  QaTrendChartCard,
  qaFindingsChartConfig,
} from "@/components/qa/qa-overview-cards";
import { qaOverviewMessages as overviewMessages } from "@/components/qa/qa-overview.messages";
import { mqmDimensionLabel } from "@/components/qa/qa-mqm-error-form";
import { qaMqmMessages as mqmMessages } from "@/components/qa/qa-mqm.messages";
import { mqmDimensions } from "@/lib/qa/mqm";
import type { ProjectQaReport } from "@/lib/qa/qa-report-client";
import type { QaExportFormat } from "@/lib/qa/qa-scorecard";
import { Text } from "@/components/ui/typography";

import { qaProjectMessages as messages } from "../qa-project.messages";
import { qaTrendReports } from "./qa-project-trend";

function breakdown(counts: Record<string, number>) {
  return Object.entries(counts)
    .filter(([, findings]) => findings > 0)
    .toSorted(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

export function QaProjectOverview({
  report,
  reports,
  cadence,
  onSelectLocale,
  onSelectCheck,
  onSelectRun,
  onExportScorecard,
  isExportingScorecard,
  exportProgress,
}: {
  report: ProjectQaReport;
  reports: ProjectQaReport[];
  cadence: "off" | "daily" | undefined;
  onSelectLocale: (locale: string) => void;
  onSelectCheck: (checkType: string) => void;
  onSelectRun: (runId: string) => void;
  onExportScorecard?: (format: QaExportFormat) => void;
  isExportingScorecard?: boolean;
  exportProgress?: QaExportProgress | null;
}) {
  const intl = useIntl();
  const locales = breakdown(report.summary.byLocale);
  const checks = breakdown(report.summary.byCheckType);
  const trend = qaTrendReports(reports, report.id).map((row) => ({
    id: row.id,
    label: intl.formatDate(row.completedAt ?? row.createdAt, { month: "short", day: "numeric" }),
    errors: row.errorCount,
    warnings: row.warningCount,
  }));
  const selectedIndex = reports.findIndex((row) => row.id === report.id);
  const previous =
    selectedIndex === -1
      ? undefined
      : reports.slice(selectedIndex + 1).find((row) => row.status === "succeeded");
  const selectedScan = intl.formatMessage(messages.selectedScanDetail);
  const quality = report.summary.quality;
  const estimation = report.summary.estimation;
  // Penalty points per MQM dimension, largest first, in the catalogue's order on ties.
  const dimensions = quality
    ? mqmDimensions
        .map((dimension) => [dimension, quality.penaltyByDimension[dimension] ?? 0] as const)
        .filter(([, points]) => points > 0)
        .toSorted(([, a], [, b]) => b - a)
    : [];
  const failingLocales = quality
    ? Object.values(quality.byLocale).filter((locale) => !locale.passed).length
    : 0;
  // The score covers translated words only; completion shows what is still missing.
  const completion =
    quality?.totalWordCount && quality.totalWordCount > quality.wordCount
      ? quality.wordCount / quality.totalWordCount
      : undefined;
  const qualityDetail = quality
    ? [
        quality.passed
          ? intl.formatMessage(messages.qualityPassedDetail, {
              threshold: intl.formatNumber(quality.threshold),
            })
          : intl.formatMessage(messages.qualityFailedDetail, {
              count: failingLocales,
              threshold: intl.formatNumber(quality.threshold),
            }),
        completion == null
          ? null
          : intl.formatMessage(messages.completionDetail, {
              percent: Math.floor(completion * 1000) / 1000,
            }),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <QaOverviewTray
      needsAction={quality ? !quality.passed : report.errorCount > 0}
      actions={
        <>
          {quality?.human ? (
            <Text tagName="span" size="xsmall" tone="subtle">
              {quality.human.findingCount > 0
                ? intl.formatMessage(messages.reviewedScore, {
                    score: intl.formatNumber(quality.human.score, { maximumFractionDigits: 1 }),
                    count: quality.human.findingCount,
                  })
                : intl.formatMessage(messages.reviewedScoreNone)}
            </Text>
          ) : null}
          {onExportScorecard ? (
            <QaExportMenu
              label={intl.formatMessage(messages.exportScorecard)}
              exportingLabel={intl.formatMessage(messages.exportingScorecard)}
              isExporting={isExportingScorecard}
              progress={exportProgress}
              onExport={onExportScorecard}
            />
          ) : null}
        </>
      }
      hint={
        locales.length || checks.length || trend.length > 1
          ? intl.formatMessage(messages.chartHint)
          : undefined
      }
      metrics={
        <StatGroup frame="none" minColumns={2}>
          <Stat
            label={intl.formatMessage(overviewMessages.errorsMetric)}
            value={intl.formatNumber(report.errorCount)}
            detail={selectedScan}
            tone={report.errorCount > 0 ? "critical" : undefined}
            {...qaCountChange(intl, previous ? report.errorCount - previous.errorCount : undefined)}
          />
          <Stat
            label={intl.formatMessage(overviewMessages.warningsMetric)}
            value={intl.formatNumber(report.warningCount)}
            detail={intl.formatMessage(messages.languagesWithFindings, { count: locales.length })}
            tone={report.warningCount > 0 ? "warning" : undefined}
            {...qaCountChange(
              intl,
              previous ? report.warningCount - previous.warningCount : undefined,
            )}
          />
          {quality ? (
            <Stat
              label={intl.formatMessage(messages.qualityMetric)}
              value={intl.formatNumber(quality.score, { maximumFractionDigits: 1 })}
              detail={qualityDetail}
              tone={quality.passed ? undefined : "critical"}
            />
          ) : (
            <Stat
              label={intl.formatMessage(overviewMessages.segmentsMetric)}
              value={intl.formatNumber(report.segmentCount)}
              detail={selectedScan}
            />
          )}
          {estimation ? (
            <Stat
              label={intl.formatMessage(messages.estimateMetric)}
              value={
                estimation.averageScore == null
                  ? "—"
                  : intl.formatNumber(estimation.averageScore, { maximumFractionDigits: 1 })
              }
              detail={intl.formatMessage(messages.estimateDetail, {
                count: estimation.belowThresholdCount,
                threshold: intl.formatNumber(estimation.threshold),
              })}
              tone={estimation.belowThresholdCount > 0 ? "warning" : undefined}
            />
          ) : (
            <Stat
              label={intl.formatMessage(messages.lastCheckedMetric)}
              value={intl.formatDate(report.completedAt ?? report.createdAt, {
                month: "short",
                day: "numeric",
              })}
              detail={intl.formatMessage(
                cadence === "daily" ? messages.scansDaily : messages.scansManual,
              )}
            />
          )}
        </StatGroup>
      }
      charts={
        <>
          <QaTrendChartCard rows={trend} selectedId={report.id} onSelect={onSelectRun} />
          <QaBarChartCard
            title={intl.formatMessage(overviewMessages.byLanguageTitle)}
            series={qaFindingsChartConfig(intl, "var(--chart-1)")}
            total={locales.length}
            onSelect={onSelectLocale}
            rows={locales.slice(0, QA_OVERVIEW_MAX_CHART_ROWS).map(([value, findings]) => ({
              id: value,
              label: value,
              findings,
            }))}
          />
          <QaBarChartCard
            title={intl.formatMessage(overviewMessages.byCheckTitle)}
            series={qaFindingsChartConfig(intl, "var(--chart-4)")}
            total={checks.length}
            onSelect={onSelectCheck}
            rows={checks.slice(0, QA_OVERVIEW_MAX_CHART_ROWS).map(([value, findings]) => ({
              id: value,
              label: qaCheckLabel(value, intl),
              findings,
            }))}
          />
          {quality ? (
            <QaBarChartCard
              title={intl.formatMessage(mqmMessages.byDimensionTitle)}
              series={{
                points: {
                  label: intl.formatMessage(mqmMessages.pointsSeries),
                  color: "var(--chart-2)",
                },
              }}
              total={dimensions.length}
              rows={dimensions.map(([dimension, points]) => ({
                id: dimension,
                label: mqmDimensionLabel(dimension, intl),
                points,
              }))}
            />
          ) : null}
        </>
      }
    />
  );
}
