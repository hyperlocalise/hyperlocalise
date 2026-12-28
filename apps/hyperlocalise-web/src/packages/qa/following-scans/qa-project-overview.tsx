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
import { Estimate, NumberSource } from "@/components/ui/estimate";
import { NoValue } from "@/components/ui/no-value";
import { Sparkline, type SparklineTone } from "@/components/ui/sparkline";
import { Stat, StatGroup } from "@/components/ui/stat";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { QaBreakdown, QaBreakdownRail } from "@/packages/qa/reviewing-findings/qa-breakdown";
import { QA_FILTER_ALL } from "@/packages/qa/reviewing-findings/qa-filters-store";
import { qaCheckLabel } from "@/packages/qa/setting-checks/qa-check-label";
import { QaMeshTray, QaTopBars } from "./graphing-results/qa-graph-cards";
import { qaCountChange } from "./graphing-results/qa-count-change";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { mqmDimensionLabel } from "@/packages/qa/setting-checks/mqm-label";
import { qaMessages as m } from "@/packages/qa/reviewing-findings/qa.messages";
import { qaCheckMessages } from "@/packages/qa/setting-checks/qa-check-label.messages";
import { mqmDimensions } from "@/packages/qa/setting-checks/mqm";
import type { ProjectQaReport } from "./qa-report";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { formatPercentDone } from "@/lib/primitives/percent-done";
import { formatDay } from "@/lib/time-zone/format-timestamp";

import { qaTrendReports } from "./graphing-results/qa-project-trend";
import { qaOverviewMessages } from "./qa-overview.messages";

export function qaBreakdownCounts(counts: Record<string, number>) {
  return Object.entries(counts)
    .filter(([, findings]) => findings > 0)
    .toSorted(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

export function QaProjectOverview({
  report,
  reports,
  cadence,
  backdrop,
}: {
  report: ProjectQaReport;
  reports: ProjectQaReport[];
  cadence: "off" | "daily" | undefined;
  /** The picture behind the figures. It fills the box they are in. */
  backdrop: ReactNode;
}) {
  const intl = useIntl();
  const locales = qaBreakdownCounts(report.summary.byLocale);
  const selectedIndex = reports.findIndex((row) => row.id === report.id);
  const previous =
    selectedIndex === -1
      ? undefined
      : reports.slice(selectedIndex + 1).find((row) => row.status === "succeeded");
  const selectedScan = intl.formatMessage(qaOverviewMessages.selectedScanDetail);
  const quality = report.summary.quality;
  const estimation = report.summary.estimation;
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
          ? intl.formatMessage(qaOverviewMessages.qualityPassedDetail, {
              threshold: intl.formatNumber(quality.threshold),
            })
          : intl.formatMessage(qaOverviewMessages.qualityFailedDetail, {
              count: failingLocales,
              threshold: intl.formatNumber(quality.threshold),
            }),
        completion == null
          ? null
          : intl.formatMessage(qaOverviewMessages.completionDetail, {
              percent: formatPercentDone(intl, completion * 100),
            }),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const trend = qaTrendReports(reports, report.id);
  const dates = trend.map((row) => formatDay(row.completedAt ?? row.createdAt, intl));
  const history = (label: string, values: number[], tone: SparklineTone) =>
    values.length > 1 ? (
      <Sparkline
        shape="bars"
        size="large"
        tone={tone}
        values={values}
        ends={[dates[0]!, dates.at(-1)!]}
        label={label}
        pointLabels={values.map((value, index) => `${dates[index]}: ${intl.formatNumber(value)}`)}
      />
    ) : undefined;
  const errorsLabel = intl.formatMessage(qaOverviewMessages.errorsMetric);
  const warningsLabel = intl.formatMessage(qaOverviewMessages.warningsMetric);
  const segmentsLabel = intl.formatMessage(qaOverviewMessages.segmentsMetric);
  const errorsChart = history(
    errorsLabel,
    trend.map((row) => row.errorCount),
    "critical",
  );
  const warningsChart = history(
    warningsLabel,
    trend.map((row) => row.warningCount),
    "warning",
  );
  const segmentsChart = history(
    segmentsLabel,
    trend.map((row) => row.segmentCount),
    "primary",
  );
  return (
    <QaMeshTray backdrop={backdrop}>
      <StatGroup variant="cards">
        <Stat
          label={intl.formatMessage(qaOverviewMessages.errorsMetric)}
          value={intl.formatNumber(report.errorCount)}
          detail={selectedScan}
          tone={report.errorCount > 0 ? "critical" : undefined}
          chart={errorsChart}
          {...qaCountChange(intl, previous ? report.errorCount - previous.errorCount : undefined)}
        />
        <Stat
          label={intl.formatMessage(qaOverviewMessages.warningsMetric)}
          value={intl.formatNumber(report.warningCount)}
          detail={intl.formatMessage(qaOverviewMessages.languagesWithFindings, {
            count: locales.length,
          })}
          tone={report.warningCount > 0 ? "warning" : undefined}
          chart={warningsChart}
          {...qaCountChange(
            intl,
            previous ? report.warningCount - previous.warningCount : undefined,
          )}
        />
        <Stat
          label={segmentsLabel}
          value={intl.formatNumber(report.segmentCount)}
          detail={intl.formatMessage(
            cadence === "daily" ? qaOverviewMessages.scansDaily : qaOverviewMessages.scansManual,
          )}
          chart={segmentsChart}
        />
        {quality ? (
          <Stat
            label={intl.formatMessage(qaOverviewMessages.qualityMetric)}
            value={intl.formatNumber(quality.score, { maximumFractionDigits: 1 })}
            detail={qualityDetail}
            tone={quality.passed ? undefined : "critical"}
            chart={
              <QaTopBars
                tone="primary"
                rows={mqmDimensions.map((dimension) => ({
                  id: dimension,
                  label: mqmDimensionLabel(dimension, intl),
                  count: quality.penaltyByDimension[dimension] ?? 0,
                }))}
              />
            }
          />
        ) : null}
        {estimation ? (
          <Stat
            label={intl.formatMessage(qaOverviewMessages.estimateMetric)}
            value={
              estimation.averageScore == null ? (
                <NoValue />
              ) : (
                <Estimate value={estimation.averageScore} />
              )
            }
            detail={
              <NumberSource kind="estimated">
                {intl.formatMessage(qaOverviewMessages.estimateSource, {
                  detail: intl.formatMessage(qaOverviewMessages.estimateDetail, {
                    count: estimation.belowThresholdCount,
                    threshold: intl.formatNumber(estimation.threshold),
                  }),
                })}
              </NumberSource>
            }
            tone={estimation.belowThresholdCount > 0 ? "warning" : undefined}
          />
        ) : null}
      </StatGroup>
      {quality?.human ? (
        <Box paddingTop="1u">
          <Text size="small">
            {quality.human.findingCount > 0
              ? intl.formatMessage(qaOverviewMessages.reviewedScore, {
                  score: intl.formatNumber(quality.human.score, { maximumFractionDigits: 1 }),
                  count: quality.human.findingCount,
                })
              : intl.formatMessage(qaOverviewMessages.reviewedScoreNone)}
          </Text>
        </Box>
      ) : null}
    </QaMeshTray>
  );
}

/** Where the scan's findings are. A row filters the list beside it. */
export function QaProjectBreakdown({
  report,
  locale,
  checkType,
  severity,
  onFilter,
}: {
  report: ProjectQaReport;
  locale: string;
  checkType: string;
  severity: string;
  onFilter: (key: "severity" | "locale" | "checkType", value: string) => void;
}) {
  const intl = useIntl();
  return (
    <QaBreakdownRail note={report.findingCount > 0}>
      <QaBreakdown
        title={intl.formatMessage(m.severity)}
        selectedId={severity}
        onSelect={(id) => onFilter("severity", id === severity ? QA_FILTER_ALL : id)}
        rows={[
          {
            id: "error",
            label: intl.formatMessage(m.errorsFilter),
            count: report.errorCount,
            tone: "critical" as const,
          },
          {
            id: "warning",
            label: intl.formatMessage(m.warningsFilter),
            count: report.warningCount,
            tone: "warning" as const,
          },
        ].filter((row) => row.count > 0)}
      />
      <QaBreakdown
        title={intl.formatMessage(qaCheckMessages.check)}
        selectedId={checkType}
        onSelect={(id) => onFilter("checkType", id === checkType ? QA_FILTER_ALL : id)}
        rows={qaBreakdownCounts(report.summary.byCheckType).map(([id, count]) => ({
          id,
          label: qaCheckLabel(id, intl),
          count,
        }))}
      />
      <QaBreakdown
        title={intl.formatMessage(m.language)}
        selectedId={locale}
        onSelect={(id) => onFilter("locale", id === locale ? QA_FILTER_ALL : id)}
        rows={qaBreakdownCounts(report.summary.byLocale).map(([id, count]) => ({
          id,
          label: formatLocaleDisplayName(intl, id),
          code: id,
          count,
        }))}
      />
    </QaBreakdownRail>
  );
}
