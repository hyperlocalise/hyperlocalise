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

import { Grid } from "@/components/ui/layout/grid";
import { useIntl } from "react-intl";
import { Bar, BarChart, XAxis, YAxis } from "recharts";

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { writerMessage } from "@/components/ui/written-by";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { describeChange, shareOf } from "@/lib/reporting/report-period";
import { REPORT_STEPS, SUMMARY_SOURCES } from "@/lib/reporting/report-units";
import { VISUAL_NODE_DESCRIPTIONS } from "@/lib/visual-workflows/catalog/node-descriptions";

import { activityTabMessages as messages } from "./activity-tab.messages";
import {
  formatCount,
  formatDuration,
  formatShare,
  statCardChange,
  stepLabel,
  taskStepLabel,
} from "./report-format";
import { chartDayLabel, spansYears } from "./report-chart";
import { ReportSection, ReportSectionState, DownloadCsvButton } from "./report-section";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { Sparkline } from "@/components/ui/sparkline";
import { Language } from "@/components/ui/language";
import { reportsPageMessages as pageMessages } from "./reports-page.messages";
import { useReportCsv, useActivityReport, useStepTimes } from "./reports-queries";
import { stepTimesQuery, type SectionInput } from "./reports-section-queries";
import type { ReportsUrlState } from "./reports-url-state";
import { SegmentedSwitch } from "./segmented-switch";

type ActivityData = NonNullable<ReturnType<typeof useActivityReport>["data"]>;

export function ActivityTab({
  input,
  onChange,
}: {
  input: SectionInput;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const activity = useActivityReport(input);
  return (
    <Rows spacing="5u">
      {activity.isPending && !activity.data ? (
        <StatGroupSkeleton count={5} />
      ) : (
        <ReportSectionState query={activity}>
          {(data) => <ActivityCards data={data} />}
        </ReportSectionState>
      )}
      <Grid columns={{ base: 1, large: ["2fr", "1fr"] }} spacing="4u">
        <ReportSectionState query={activity} showFailure={false} skeletonHeight={70}>
          {(data) => <FinishedWordsChart data={data} onChange={onChange} />}
        </ReportSectionState>
        <ReportSectionState query={activity} showFailure={false} skeletonHeight={70}>
          {(data) => <FinishedByLanguage data={data} />}
        </ReportSectionState>
      </Grid>
      <StepTimesSection input={input} />
    </Rows>
  );
}

function ActivityCards({ data }: { data: ActivityData }) {
  const intl = useIntl();
  const { current, previous, period } = data;
  const change = (now: number | null, before: number | null, share = false) =>
    statCardChange(
      intl,
      describeChange({
        current: now,
        previous: before,
        hasEarlierData: period.hasEarlierData,
        share,
      }),
      period.days,
    );
  // Strings no open task holds any more (their task failed, was cancelled or deleted) will not be
  // finished, so Progress leaves them out of what it divides by.
  const progressOf = (totals: typeof current) =>
    shareOf(totals.arrivedDone, totals.arrived - totals.abandoned);
  const progress = progressOf(current);
  return (
    <Rows spacing="1u">
      <StatGroup>
        <Stat
          featured
          label={intl.formatMessage(messages.wordsFinished)}
          value={formatCount(intl, current.finished)}
          {...change(current.finished, previous.finished)}
          goodWhen="up"
          hint={intl.formatMessage(messages.wordsFinishedDetail)}
          // The series follows the chart's step; the cards are about translation.
          chart={
            data.step === "translation" ? (
              <Sparkline
                size="small"
                values={data.series.map((point) =>
                  SUMMARY_SOURCES.reduce((sum, key) => sum + point[key], 0),
                )}
              />
            ) : undefined
          }
        />
        <Stat
          label={intl.formatMessage(messages.progress)}
          value={formatShare(intl, progress)}
          {...change(progress, progressOf(previous), true)}
          goodWhen="up"
          hint={intl.formatMessage(messages.progressDetail)}
        />
        <Stat
          label={intl.formatMessage(messages.wordsToTranslate)}
          value={formatCount(intl, current.arrived)}
          {...change(current.arrived, previous.arrived)}
          hint={intl.formatMessage(messages.wordsToTranslateDetail)}
        />
        <Stat
          label={intl.formatMessage(messages.wordsReviewed)}
          value={formatCount(intl, current.reviewed)}
          {...change(current.reviewed, previous.reviewed)}
          goodWhen="up"
          hint={intl.formatMessage(messages.wordsReviewedDetail)}
        />
        <Stat
          label={intl.formatMessage(messages.sourceWords)}
          value={formatCount(intl, current.source)}
          {...change(current.source, previous.source)}
          hint={intl.formatMessage(messages.sourceWordsDetail)}
        />
      </StatGroup>
      {current.uncounted > 0 ? (
        <Text size="xsmall" tone="subtle">
          {intl.formatMessage(pageMessages.notCounted, { count: current.uncounted })}
        </Text>
      ) : null}
    </Rows>
  );
}

function FinishedWordsChart({
  data,
  onChange,
}: {
  data: ActivityData;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  const weekly = data.period.interval === "week";
  const withYear = spansYears(data.period);
  // The colors are those of `WrittenBy`.
  // Where the finished text came from, bottom to top of each bar; "unknown" only shows when it occurs.
  const config = {
    memory: { label: intl.formatMessage(writerMessage("memory")), color: "var(--chart-3)" },
    ai: { label: intl.formatMessage(writerMessage("ai")), color: "var(--chart-4)" },
    import: { label: intl.formatMessage(writerMessage("import")), color: "var(--chart-5)" },
    person: { label: intl.formatMessage(writerMessage("person")), color: "var(--chart-1)" },
    unknown: { label: intl.formatMessage(messages.fromUnknown), color: "var(--chart-band-new)" },
  } satisfies ChartConfig;
  const rows = data.series.map((point) => ({
    ...point,
    label: chartDayLabel(intl, point.start, { weekly, withYear }),
  }));
  const totals = SUMMARY_SOURCES.map(
    (key) => [key, data.series.reduce((sum, point) => sum + point[key], 0)] as const,
  );
  const shown = (["memory", "ai", "import", "person", "unknown"] as const).filter(
    (key) => key !== "unknown" || totals.some(([name, units]) => name === "unknown" && units > 0),
  );
  const finished = totals.reduce((sum, [, units]) => sum + units, 0);
  const title = intl.formatMessage(weekly ? messages.finishedPerWeek : messages.finishedPerDay);
  const unchangedShare = shareOf(data.current.finishedUnchanged, data.current.finishedByPerson);
  return (
    <ReportSection
      title={title}
      description={intl.formatMessage(messages.finishedChartDetail, {
        step: stepLabel(intl, data.step),
      })}
      actions={
        <>
          <Row
            spacing="1.5u"
            wrap="wrap"
            constrainChildren={false}
            textSize="xsmall"
            textTone="subtle"
            width="auto"
          >
            {shown.map((key) => (
              <Box tagName="span" key={key} display="inline-flex" alignY="center" spacing="1u">
                <span
                  aria-hidden
                  className="size-2.5 rounded-xs"
                  style={{ background: config[key].color }}
                />
                {config[key].label}
              </Box>
            ))}
          </Row>
          {/* The step the chart and the list by language show; the cards are about translation. */}
          <SegmentedSwitch
            label={intl.formatMessage(messages.chartStep)}
            value={data.step}
            options={REPORT_STEPS.map((step) => ({ value: step, label: stepLabel(intl, step) }))}
            onChange={(step) => onChange({ step })}
          />
        </>
      }
    >
      <ChartContainer
        config={config}
        role="img"
        aria-label={intl.formatMessage(messages.chartSummary, {
          finished: Math.round(finished),
          people: formatCount(intl, totals.find(([name]) => name === "person")?.[1] ?? 0),
          from: chartDayLabel(intl, data.period.from, { withYear }),
          to: chartDayLabel(intl, data.period.to, { withYear }),
        })}
      >
        <BarChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis hide allowDecimals={false} />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                indicator="dot"
                formatValue={(value) => formatCount(intl, value)}
              />
            }
          />
          {shown.map((key, index) => (
            <Bar
              key={key}
              dataKey={key}
              stackId="finished"
              fill={`var(--color-${key})`}
              radius={index === shown.length - 1 ? [4, 4, 0, 0] : undefined}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ChartContainer>
      {/* How much of what people finished at this step was the text they were given, kept as it was. */}
      {data.current.finishedByPerson > 0 ? (
        <Text size="small" tone="subtle">
          {intl.formatMessage(messages.unchangedNote, {
            people: Math.round(data.current.finishedByPerson),
            step: stepLabel(intl, data.step),
            share: formatShare(intl, unchangedShare),
          })}
        </Text>
      ) : null}
    </ReportSection>
  );
}

function FinishedByLanguage({ data }: { data: ActivityData }) {
  const intl = useIntl();
  const largest = data.byLanguage[0]?.units ?? 0;
  return (
    <ReportSection
      title={intl.formatMessage(messages.finishedByLanguage)}
      description={intl.formatMessage(messages.finishedByLanguageDetail, {
        step: stepLabel(intl, data.step),
      })}
    >
      {data.byLanguage.length === 0 ? (
        <Text size="small" tone="subtle">
          {intl.formatMessage(pageMessages.noData)}
        </Text>
      ) : (
        <List spacing="1u">
          {data.byLanguage.map((row) => (
            <Grid
              tagName="li"
              key={row.targetLocale}
              columns={["6.5rem", "fill", "auto"]}
              spacing="1.5u"
              alignY="center"
              textSize="small"
            >
              <Text tagName="span" size="inherit">
                <Language locale={row.targetLocale} show="code" />
              </Text>
              <span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full bg-[var(--chart-1)]"
                  style={{ width: `${largest ? Math.max(2, (row.units / largest) * 100) : 0}%` }}
                />
              </span>
              <Text tagName="span" numeric="tabular" size="inherit">
                {formatCount(intl, row.units)}
              </Text>
            </Grid>
          ))}
        </List>
      )}
    </ReportSection>
  );
}

function workflowStepName(nodeType: string) {
  return (
    (VISUAL_NODE_DESCRIPTIONS as Record<string, { title: string } | undefined>)[nodeType]?.title ??
    nodeType
  );
}

/** A task, language or step is chosen, which some sections cannot follow. */
function narrowedBeyondProject(input: SectionInput) {
  return Boolean(input.state.jobId || input.state.targetLocale || input.state.step === "review");
}

function StepTimesSection({ input }: { input: SectionInput }) {
  const intl = useIntl();
  const csv = useReportCsv(input.organizationSlug);
  const stepTimes = useStepTimes(input);
  return (
    <ReportSection
      title={intl.formatMessage(messages.stepTimes)}
      description={
        narrowedBeyondProject(input)
          ? `${intl.formatMessage(messages.stepTimesDetail)}. ${intl.formatMessage(messages.stepTimesFiltersNote)}`
          : intl.formatMessage(messages.stepTimesDetail)
      }
      actions={
        <DownloadCsvButton download={() => csv.section("step-times", stepTimesQuery(input))} />
      }
    >
      <ReportSectionState
        query={stepTimes}
        isEmpty={(data) =>
          data.logged.length === 0 &&
          data.automated.taskRuns.runs === 0 &&
          data.automated.workflowSteps.length === 0
        }
      >
        {(data) => (
          <Table density="compact" rowHover aria-label={intl.formatMessage(messages.stepTimes)}>
            <TableHeader>
              <TableRow>
                <TableHead>{intl.formatMessage(messages.stepColumn)}</TableHead>
                <TableHead numeric>{intl.formatMessage(messages.timeColumn)}</TableHead>
                <TableHead numeric>{intl.formatMessage(messages.whoColumn)}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.logged.map((row) => (
                <TableRow key={row.taskStep}>
                  <TableCell>
                    {intl.formatMessage(messages.loggedStep, {
                      step: taskStepLabel(intl, row.taskStep),
                    })}
                  </TableCell>
                  <TableCell numeric>{formatDuration(intl, row.minutes)}</TableCell>
                  <TableCell numeric>
                    {intl.formatMessage(messages.peopleCount, { count: row.people })}
                  </TableCell>
                </TableRow>
              ))}
              {data.automated.taskRuns.runs > 0 ? (
                <>
                  <TableRow>
                    <TableCell>{intl.formatMessage(messages.taskRuns)}</TableCell>
                    <TableCell numeric>
                      {formatDuration(intl, data.automated.taskRuns.milliseconds / 60_000)}
                    </TableCell>
                    <TableCell numeric>
                      {intl.formatMessage(messages.runsCount, {
                        count: data.automated.taskRuns.runs,
                      })}
                    </TableCell>
                  </TableRow>
                  {/* The runs' stages that amount to a minute; the run count stays on the row above. */}
                  {data.automated.taskRuns.stages
                    .filter((row) => row.milliseconds >= 30_000)
                    .map((row) => (
                      <TableRow key={row.stage}>
                        <TableCell indent tone="subtle">
                          {intl.formatMessage(messages.taskRunStage, {
                            stage: intl.formatMessage(messages[`stage_${row.stage}`]),
                          })}
                        </TableCell>
                        <TableCell numeric>
                          {formatDuration(intl, row.milliseconds / 60_000)}
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    ))}
                </>
              ) : null}
              {data.automated.workflowSteps.map((row) => (
                <TableRow key={row.nodeType}>
                  <TableCell>
                    {intl.formatMessage(messages.workflowStep, {
                      step: workflowStepName(row.nodeType),
                    })}
                  </TableCell>
                  <TableCell numeric>{formatDuration(intl, row.milliseconds / 60_000)}</TableCell>
                  <TableCell numeric>
                    {intl.formatMessage(messages.runsCount, { count: row.runs })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </ReportSectionState>
    </ReportSection>
  );
}
