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
import { Sparkline, type SparklineTone } from "@/components/ui/sparkline";
import { Stat, StatGroup } from "@/components/ui/stat";
import { useIntl } from "react-intl";

import { QaBreakdown, QaBreakdownRail } from "@/components/qa/qa-breakdown";
import { QA_FILTER_ALL } from "@/components/qa/qa-filters-store";
import { qaCheckLabel } from "@/components/qa/qa-findings-table";
import { QaMeshTray, QaTopBars } from "@/components/qa/qa-graph-cards";
import { qaCountChange } from "@/components/qa/qa-overview-cards";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { qaOverviewMessages as overviewMessages } from "@/components/qa/qa-overview.messages";
import { mqmDimensionLabel } from "@/components/qa/qa-mqm-error-form";
import { qaMessages as m } from "@/components/qa/qa.messages";
import { mqmDimensions } from "@/lib/qa/mqm";
import type { ProjectQaReport } from "@/lib/qa/qa-report-client";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { qaProjectMessages as messages } from "../qa-project.messages";
import { qaTrendReports } from "./qa-project-trend";

export function qaBreakdownCounts(counts: Record<string, number>) {
  return Object.entries(counts)
    .filter(([, findings]) => findings > 0)
    .toSorted(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

export function QaProjectOverview({
  report,
  reports,
  cadence,
}: {
  report: ProjectQaReport;
  reports: ProjectQaReport[];
  cadence: "off" | "daily" | undefined;
}) {
  const intl = useIntl();
  const locales = qaBreakdownCounts(report.summary.byLocale);
  const selectedIndex = reports.findIndex((row) => row.id === report.id);
  const previous =
    selectedIndex === -1
      ? undefined
      : reports.slice(selectedIndex + 1).find((row) => row.status === "succeeded");
  const selectedScan = intl.formatMessage(messages.selectedScanDetail);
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

  const trend = qaTrendReports(reports, report.id);
  const dates = trend.map((row) =>
    intl.formatDate(row.completedAt ?? row.createdAt, { month: "short", day: "numeric" }),
  );
  const history = (label: string, values: number[], tone: SparklineTone) =>
    values.length > 1 ? (
      <Sparkline
        shape="bars"
        size="large"
        tone={tone}
        values={values}
        label={label}
        pointLabels={values.map((value, index) => `${dates[index]}: ${intl.formatNumber(value)}`)}
      />
    ) : undefined;
  const errorsLabel = intl.formatMessage(overviewMessages.errorsMetric);
  const warningsLabel = intl.formatMessage(overviewMessages.warningsMetric);
  const segmentsLabel = intl.formatMessage(overviewMessages.segmentsMetric);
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
    <QaMeshTray>
      <StatGroup variant="cards">
        <Stat
          label={intl.formatMessage(overviewMessages.errorsMetric)}
          value={intl.formatNumber(report.errorCount)}
          detail={selectedScan}
          tone={report.errorCount > 0 ? "critical" : undefined}
          chart={errorsChart}
          {...qaCountChange(intl, previous ? report.errorCount - previous.errorCount : undefined)}
        />
        <Stat
          label={intl.formatMessage(overviewMessages.warningsMetric)}
          value={intl.formatNumber(report.warningCount)}
          detail={intl.formatMessage(messages.languagesWithFindings, { count: locales.length })}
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
            cadence === "daily" ? messages.scansDaily : messages.scansManual,
          )}
          chart={segmentsChart}
        />
        {quality ? (
          <Stat
            label={intl.formatMessage(messages.qualityMetric)}
            value={intl.formatNumber(quality.score, { maximumFractionDigits: 1 })}
            detail={qualityDetail}
            tone={quality.passed ? undefined : "critical"}
            chart={
              <QaTopBars
                tone="active"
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
        ) : null}
      </StatGroup>
      {quality?.human ? (
        <Box paddingTop="1u">
          <Text size="small">
            {quality.human.findingCount > 0
              ? intl.formatMessage(messages.reviewedScore, {
                  score: intl.formatNumber(quality.human.score, { maximumFractionDigits: 1 }),
                  count: quality.human.findingCount,
                })
              : intl.formatMessage(messages.reviewedScoreNone)}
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
        title={intl.formatMessage(m.check)}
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
