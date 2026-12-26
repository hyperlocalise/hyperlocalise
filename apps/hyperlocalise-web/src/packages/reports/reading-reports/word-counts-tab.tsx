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
"use client";

import { NoValue } from "@/components/ui/no-value";
import { useIntl } from "react-intl";

import { weekDayName } from "@/lib/primitives/week-start/week-start";

import { resolvePeriod } from "@/packages/reports/measuring-work/report-period";
import {
  BAND_TIER_OF,
  REPORT_STEPS,
  WORD_COUNT_INTERVALS,
  WORD_COUNT_SPLITS,
  type BandTier,
  type TaskStep,
  type WordTaskStep,
} from "@/packages/reports/measuring-work/report-units";
import { MATCH_BUCKETS } from "@/packages/reports/measuring-work/match-bands";
import { BarChart, type BarChartSeries } from "@/components/ui/bar-chart";
import { seriesColor, type ChartColor } from "@/components/ui/chart-color";
import { Language } from "@/components/ui/language";
import { RankedBars } from "@/components/ui/ranked-bars";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { MatchBandTable, visibleBands } from "@/packages/reports/showing-figures/match-band-table";
import {
  barEnd,
  chartDayLabel,
  reportBar,
  spansYears,
} from "@/packages/reports/showing-figures/report-chart";
import {
  bandLabel,
  formatCount,
  formatShare,
  joinSentences,
  stepLabel,
  taskStepLabel,
  unitLabel,
} from "@/packages/reports/showing-figures/report-format";
import {
  ReportPager,
  ReportSection,
  ReportSectionState,
} from "@/packages/reports/showing-figures/report-section";
import { DownloadCsvButton } from "@/packages/reports/showing-figures/download-csv-button";
import { UnitSwitch } from "@/packages/reports/showing-figures/unit-switch";
import { reportSectionMessages } from "@/packages/reports/showing-figures/report-section.messages";
import type { ReportFile, ReportRead } from "@/packages/reports/showing-figures/report-read";
import type { WordCountRow, WordCountsReport, WordSeriesReport } from "./word-counts-report";
import type { ReportView } from "@/packages/reports/filtering-reports/report-dates";
import { reportDates } from "@/packages/reports/filtering-reports/report-dates";
import {
  defaultReportStep,
  type ReportsUrlState,
} from "@/packages/reports/filtering-reports/reports-url-state";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { SegmentedSwitch } from "@/packages/reports/showing-figures/segmented-switch";
import { wordCountsTabMessages as messages } from "./word-counts-tab.messages";

const TIER_MESSAGES = {
  exact: messages.tierExact,
  high: messages.tierHigh,
  fuzzy: messages.tierFuzzy,
  low: messages.tierLow,
  new: messages.tierNew,
} as const satisfies Record<BandTier, unknown>;

/** Band tiers in one hue, the strongest match most prominent; new work, with no match, in grey. */
const TIER_COLORS: Record<BandTier, ChartColor> = {
  exact: "band-1",
  high: "band-2",
  fuzzy: "band-3",
  low: "band-4",
  new: "band-new",
};

/** Each task step keeps its color whichever steps a chart shows. */
const TASK_STEP_COLORS: Record<WordTaskStep, ChartColor> = {
  translate: "blue",
  proofread: "teal",
  no_task: "purple",
  post_edit: "pink",
  other: "grey",
};

const SPLIT_MESSAGES = {
  project: messages.splitProject,
  language: messages.splitLanguage,
  band: messages.splitBand,
  task_step: messages.splitTaskStep,
} as const;

const PER_MESSAGES = {
  day: messages.perDay,
  week: messages.perWeek,
  month: messages.perMonth,
} as const;

type Intl = ReturnType<typeof useIntl>;

function wordTaskStepLabel(intl: Intl, step: WordTaskStep) {
  return step === "no_task"
    ? intl.formatMessage(messages.noTask)
    : taskStepLabel(intl, step as TaskStep);
}

/**
 * The chart's series: projects and languages by rank, "Other" in grey; band tiers and task steps in
 * colors of their own.
 */
function volumeSeries(intl: Intl, data: WordSeriesReport): BarChartSeries[] {
  return data.groups.map((group, index) => {
    const key = group.key ?? `${index}`;
    if (data.split === "band") {
      const tier = group.key as BandTier;
      return { key, label: intl.formatMessage(TIER_MESSAGES[tier]), color: TIER_COLORS[tier] };
    }
    if (data.split === "task_step") {
      const step = group.key as WordTaskStep;
      return { key, label: wordTaskStepLabel(intl, step), color: TASK_STEP_COLORS[step] };
    }
    if (group.other)
      return { key: "other", label: intl.formatMessage(messages.otherSeries), color: "grey" };
    return {
      key,
      label: group.name ?? group.key ?? "",
      display:
        data.split === "language" && group.key ? (
          <Language locale={group.key} show="name" />
        ) : undefined,
      color: seriesColor(index),
    };
  });
}

/**
 * What the chart counts, whether some series are folded into Other or a string counts in each
 * of its tasks, how its bars run, and whether a bar at either end covers only part of its week
 * or month.
 */
function chartDetail(intl: Intl, data: WordSeriesReport) {
  const first = data.points[0];
  const last = data.points.at(-1);
  const partial =
    first !== undefined &&
    last !== undefined &&
    (first.start < data.period.from || barEnd(last.start, data.per) > data.period.to);
  const other = data.groups.some((group) => group.other);
  return joinSentences([
    intl.formatMessage(data.mode === "arrived" ? messages.chartArrived : messages.chartFinished, {
      unit: unitLabel(intl, data.unit),
    }),
    // Said only when some are folded into Other.
    data.split === "project" && other ? intl.formatMessage(messages.chartRankedProjects) : null,
    data.split === "language" && other ? intl.formatMessage(messages.chartRankedLanguages) : null,
    data.split === "task_step" && data.mode === "arrived"
      ? intl.formatMessage(messages.chartPerTask)
      : null,
    intl.formatMessage(
      { day: messages.chartDays, week: messages.chartWeeks, month: messages.chartMonths }[data.per],
      { weekday: weekDayName(intl, data.period.weekStart ?? "monday") },
    ),
    partial ? intl.formatMessage(messages.chartPartial) : null,
  ]);
}

/** Units each day, week or month, split as chosen, with its own switches for both. */
function VolumeChart({
  view,
  series,
  onChange,
}: {
  view: ReportView;
  series: ReportRead<WordSeriesReport>;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  const data = series.data;
  // Nothing in the period under any split: the table says so on its own.
  if (data && data.groups.length === 0) return null;
  // The chosen bar length, else the period's own, worked out as the server does, so the switch
  // shows the new choice while the chart for it loads.
  const per =
    view.state.per ??
    resolvePeriod({
      ...reportDates(view.state, view.today, view.startedDay),
      today: view.today,
      startedDay: view.startedDay,
    }).interval;
  return (
    <ReportSection
      title={intl.formatMessage(messages.chartTitle)}
      description={data ? chartDetail(intl, data) : undefined}
      actions={
        <>
          <SegmentedSwitch
            label={intl.formatMessage(messages.splitBy)}
            value={view.state.split}
            options={WORD_COUNT_SPLITS.map((split) => ({
              value: split,
              label: intl.formatMessage(SPLIT_MESSAGES[split]),
            }))}
            onChange={(split) => onChange({ split })}
          />
          <SegmentedSwitch
            label={intl.formatMessage(messages.barLength)}
            value={per}
            options={WORD_COUNT_INTERVALS.map((option) => ({
              value: option,
              label: intl.formatMessage(PER_MESSAGES[option]),
            }))}
            onChange={(option) => onChange({ per: option })}
          />
        </>
      }
    >
      <ReportSectionState query={series} chart>
        {(shown) => {
          // A first week or month can start in the year before the period does.
          const withYear = spansYears({
            from: shown.points[0]?.start ?? shown.period.from,
            to: shown.period.to,
          });
          const entries = volumeSeries(intl, shown);
          const totals = entries.map((_, index) =>
            shown.points.reduce((sum, point) => sum + (point.units[index] ?? 0), 0),
          );
          return (
            <BarChart
              label={intl.formatMessage(messages.chartSummary, {
                unit: unitLabel(intl, shown.unit),
                from: chartDayLabel(intl, shown.period.from, { withYear }),
                to: chartDayLabel(intl, shown.period.to, { withYear }),
                total: formatCount(
                  intl,
                  totals.reduce((sum, value) => sum + value, 0),
                ),
                parts: intl.formatList(
                  entries.map((entry, index) =>
                    intl.formatMessage(messages.chartSummaryPart, {
                      name: entry.label,
                      count: formatCount(intl, totals[index] ?? 0),
                    }),
                  ),
                ),
              })}
              legend
              series={entries}
              rows={shown.points.map((point) => ({
                ...reportBar(intl, point.start, {
                  per: shown.per,
                  period: shown.period,
                  today: view.today,
                  withYear,
                }),
                values: point.units,
              }))}
              formatValue={(value) => formatCount(intl, value)}
            />
          );
        }}
      </ReportSectionState>
    </ReportSection>
  );
}

/**
 * Each match band's units and share of the table's total, each bar in the color of its tier, as the
 * chart split by match band draws it.
 */
function BandSummary({ data }: { data: WordCountsReport }) {
  const intl = useIntl();
  const bands = MATCH_BUCKETS.filter((bucket) => (data.bandTotals[bucket] ?? 0) > 0);
  if (bands.length === 0) return null;
  const title = intl.formatMessage(messages.bandsTitle);
  return (
    <ReportSection
      title={title}
      description={intl.formatMessage(messages.bandsDetail, { unit: unitLabel(intl, data.unit) })}
    >
      <RankedBars
        label={title}
        rows={bands.map((bucket) => {
          const count = data.bandTotals[bucket] ?? 0;
          return {
            key: bucket,
            label: bandLabel(intl, bucket),
            value: count,
            valueLabel: formatCount(intl, count),
            detail: formatShare(intl, count / data.total),
            color: TIER_COLORS[BAND_TIER_OF[bucket]],
          };
        })}
      />
    </ReportSection>
  );
}

/** The Word counts report: units over time and by match band. */
export function WordCountsTab({
  view,
  counts,
  series,
  onDownload,
  onChange,
}: {
  view: ReportView;
  counts: ReportRead<WordCountsReport>;
  /** The volume chart's figures, read apart from the table so changing the chart leaves it be. */
  series: ReportRead<WordSeriesReport>;
  /** Fetches the table as CSV, with the filters on screen. */
  onDownload: () => Promise<ReportFile>;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  const { state } = view;
  const taskName = (row: WordCountRow) =>
    row.jobId === null
      ? intl.formatMessage(messages.noTask)
      : (row.jobTitle ?? intl.formatMessage(messages.deletedTask));
  return (
    <Rows spacing="2u">
      <Row spacing="1u" wrap="wrap" constrainChildren={false}>
        <SegmentedSwitch
          label={intl.formatMessage(messages.whichWords)}
          value={state.mode}
          options={[
            { value: "arrived", label: intl.formatMessage(messages.arrived) },
            { value: "finished", label: intl.formatMessage(messages.finished) },
          ]}
          onChange={(mode) => onChange({ mode })}
        />
        <SegmentedSwitch
          label={intl.formatMessage(reportsFiltersMessages.step)}
          value={state.step ?? "translation"}
          options={REPORT_STEPS.map((step) => ({ value: step, label: stepLabel(intl, step) }))}
          onChange={(step) => onChange({ step: step === defaultReportStep("words") ? null : step })}
        />
        <UnitSwitch value={state.unit} onChange={(unit) => onChange({ unit })} />
      </Row>
      <VolumeChart view={view} series={series} onChange={onChange} />
      {counts.data ? <BandSummary data={counts.data} /> : null}
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
      >
        <SegmentedSwitch
          label={intl.formatMessage(messages.groupBy)}
          value={state.groupBy}
          options={[
            { value: "project", label: intl.formatMessage(messages.byProject) },
            { value: "task", label: intl.formatMessage(messages.byTask) },
            { value: "week", label: intl.formatMessage(messages.byWeek) },
            { value: "language", label: intl.formatMessage(messages.byLanguage) },
            { value: "task_step", label: intl.formatMessage(messages.byTaskStep) },
          ]}
          onChange={(groupBy) => onChange({ groupBy })}
        />
        <DownloadCsvButton download={onDownload} />
      </Row>
      <ReportSectionState
        query={counts}
        isEmpty={(data) => data.rows.length === 0}
        skeletonHeight={80}
      >
        {(data) => {
          // Labels follow the counts on screen, which stay while the next ones load.
          const byTask = data.groupBy === "task";
          const byWeek = data.groupBy === "week";
          const byLanguage = data.groupBy === "language";
          const byTaskStep = data.groupBy === "task_step";
          const unitName = unitLabel(intl, data.unit);
          const weekOf = (week: string) =>
            intl.formatMessage(messages.weekOf, {
              date: intl.formatDate(`${week}T00:00:00Z`, {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              }),
            });
          return (
            <>
              <Text size="small" tone="subtle">
                {joinSentences([
                  intl.formatMessage(
                    data.mode === "arrived" ? messages.arrivedNote : messages.finishedNote,
                    { unit: unitName },
                  ),
                  data.mode === "arrived" && (byTask || byTaskStep)
                    ? intl.formatMessage(messages.perTaskNote)
                    : null,
                  data.unit === "characters" || data.unit === "characters_with_spaces"
                    ? intl.formatMessage(reportSectionMessages.charactersNote)
                    : null,
                ])}
              </Text>
              <MatchBandTable
                label={intl.formatMessage(messages.tableLabel)}
                rows={data.rows}
                rowKey={(row) =>
                  [row.week, row.jobId, row.projectId, row.taskStep, row.targetLocale].join(":")
                }
                bands={visibleBands(data.bandTotals, data.rows)}
                leading={[
                  ...(byWeek
                    ? [
                        {
                          key: "week",
                          header: intl.formatMessage(messages.weekColumn),
                          cell: (row: WordCountRow) => (row.week ? weekOf(row.week) : <NoValue />),
                        },
                      ]
                    : []),
                  ...(byTask
                    ? [
                        {
                          key: "task",
                          header: intl.formatMessage(messages.taskColumn),
                          cell: taskName,
                        },
                      ]
                    : byTaskStep
                      ? [
                          {
                            key: "taskStep",
                            header: intl.formatMessage(messages.taskStepColumn),
                            cell: (row: WordCountRow) =>
                              row.taskStep ? wordTaskStepLabel(intl, row.taskStep) : <NoValue />,
                          },
                        ]
                      : byLanguage
                        ? []
                        : [
                            {
                              key: "project",
                              header: intl.formatMessage(messages.projectColumn),
                              cell: (row: WordCountRow) => row.projectName ?? row.projectId,
                            },
                          ]),
                  {
                    key: "language",
                    header: intl.formatMessage(messages.languageColumn),
                    cell: (row) => row.targetLocale,
                    // The row's own name when grouped by language.
                    muted: !byLanguage,
                  },
                ]}
                trailing={[
                  {
                    key: "total",
                    header: intl.formatMessage(messages.totalColumn),
                    cell: (row) => formatCount(intl, row.total),
                    numeric: true,
                  },
                ]}
                totals={{ bands: data.bandTotals, trailing: [formatCount(intl, data.total)] }}
              />
              {data.uncounted > 0 && data.unit !== "strings" ? (
                <Text size="small" tone="subtle">
                  {intl.formatMessage(reportSectionMessages.notCounted, { count: data.uncounted })}
                </Text>
              ) : null}
              {byTask ? (
                <ReportPager
                  page={data.page}
                  pageSize={data.pageSize}
                  total={data.groupCount}
                  onPage={(page) => onChange({ page })}
                />
              ) : null}
            </>
          );
        }}
      </ReportSectionState>
    </Rows>
  );
}
