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

import { EstimatedUsd } from "@/packages/reports/showing-figures/usd-amount";
import { NoValue } from "@/components/ui/no-value";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { type ReactElement, type ReactNode, useState } from "react";
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  OPEN_TASK_STATUSES,
  REPORT_STEPS,
  type ReportStep,
  type ReportUnit,
} from "@/packages/reports/measuring-work/report-units";

import { rateText } from "@/packages/reports/pricing-work/rate-text";
import { PostEditBandsTable } from "@/packages/reports/showing-figures/post-edit-bands-table";
import { postEditBandsTableMessages } from "@/packages/reports/showing-figures/post-edit-bands-table.messages";
import { MatchBandTable, visibleBands } from "@/packages/reports/showing-figures/match-band-table";
import type { BandCounts } from "@/packages/reports/measuring-work/match-bands";
import {
  formatCount,
  formatDuration,
  formatShare,
  formatUsd,
  stepLabel,
  unitLabel,
} from "@/packages/reports/showing-figures/report-format";
import {
  ReportEmpty,
  ReportSection,
  ReportSectionState,
} from "@/packages/reports/showing-figures/report-section";
import { DownloadCsvButton } from "@/packages/reports/showing-figures/download-csv-button";
import { Stat, StatGroup } from "@/components/ui/stat";
import { Language } from "@/components/ui/language";
import { reportSectionMessages } from "@/packages/reports/showing-figures/report-section.messages";
import type { ReportFile, ReportRead } from "@/packages/reports/showing-figures/report-read";
import type { TaskStepPricing } from "@/packages/reports/pricing-work/task-pricing";
import { analysisOutcome } from "./task-analysis";
import type { TaskAnalysisState, TaskFigures, TaskTimeEntry } from "./task-figures";
import { SegmentedSwitch } from "@/packages/reports/showing-figures/segmented-switch";
import { taskReportMessages as messages } from "./task-report.messages";
import { UnitSwitch } from "@/packages/reports/showing-figures/unit-switch";

type Intl = ReturnType<typeof useIntl>;
/** The task's words and match bands, shown to the roles that see Reports. */
type TaskWords = NonNullable<TaskFigures["words"]>;
type WordRow = TaskWords["rows"][number];
/** What a form shown over the report is given to say that it is over. */
type FormProps = { onSaved: () => void; onClose: () => void };

/** A day, written as a UTC date: Reports keeps days in UTC. */
function utcDay(intl: Intl, value: string) {
  return intl.formatDate(value, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A task's own report, on its Report tab: its whole life, whatever the dates. */
export function TaskReport({
  report,
  analysis,
  step,
  unit,
  financial,
  reloading,
  onStepChange,
  onUnitChange,
  onDownload,
  renderReportsLink,
  renderLogTimeDialog,
  renderEditTimeDialog,
  renderPricingDialog,
}: {
  report: ReportRead<TaskFigures>;
  /** How far counting the task's strings has got, for the roles that see its words. */
  analysis: TaskAnalysisState[] | undefined;
  step: ReportStep;
  unit: ReportUnit;
  /** Whether the person sees money; others see only their own time. */
  financial: boolean;
  /** Figures are being read again or failed to, so a form opened now would start from old ones. */
  reloading: boolean;
  onStepChange: (step: ReportStep) => void;
  onUnitChange: (unit: ReportUnit) => void;
  /** Fetches the task's words as CSV, with the step and unit on screen. */
  onDownload: () => Promise<ReportFile>;
  /** A link to the task on the Reports page. */
  renderReportsLink: (task: TaskFigures["task"], label: ReactNode) => ReactElement;
  renderLogTimeDialog: (props: FormProps & { task: TaskFigures["task"] }) => ReactNode;
  renderEditTimeDialog: (
    props: FormProps & { entry: TaskTimeEntry; onDeleted: () => void },
  ) => ReactNode;
  renderPricingDialog: (props: FormProps & { pricing: TaskStepPricing }) => ReactNode;
}) {
  const intl = useIntl();
  const state = analysis?.find((row) => row.step === step);
  return (
    <ReportSectionState query={report} skeletonHeight={105}>
      {(data) => (
        <Rows spacing="3u">
          <Row
            spacing="1.5u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <Text size="small" tone="subtle">
              {intl.formatMessage(messages.intro)}
            </Text>
            {renderReportsLink(
              data.task,
              <>
                {intl.formatMessage(messages.openInReports)}
                <ArrowSquareOutIcon aria-hidden />
              </>,
            )}
          </Row>
          {/* Words, match bands and money are for the roles that see Reports; others see their time. */}
          {data.words ? (
            <>
              {/* Nothing to add up while the step's strings are being counted. */}
              {analysisOutcome(data.words, step, state) === "counting" ? null : (
                <TaskCards data={data} words={data.words} step={step} />
              )}
              <ReportSection
                title={intl.formatMessage(messages.matchAnalysis)}
                description={intl.formatMessage(messages.matchAnalysisDetail)}
                actions={
                  <>
                    <SegmentedSwitch
                      label={intl.formatMessage(messages.stepSwitch)}
                      value={step}
                      options={REPORT_STEPS.map((value) => ({
                        value,
                        label: stepLabel(intl, value),
                      }))}
                      onChange={onStepChange}
                    />
                    <UnitSwitch value={unit} onChange={onUnitChange} />
                    <DownloadCsvButton download={onDownload} />
                  </>
                }
              >
                <MatchAnalysis data={data} words={data.words} step={step} state={state} />
              </ReportSection>
              <TaskPostEdit words={data.words} step={step} unit={unit} />
            </>
          ) : null}
          <TimeSection
            financial={financial}
            data={data}
            reloading={reloading}
            renderLogTimeDialog={renderLogTimeDialog}
            renderEditTimeDialog={renderEditTimeDialog}
          />
          {data.pricing ? (
            <PricingSection
              reloading={reloading}
              pricing={data.pricing}
              canEdit={data.canSetPricing}
              ended={!OPEN_TASK_STATUSES.has(data.task.status)}
              renderPricingDialog={renderPricingDialog}
            />
          ) : null}
        </Rows>
      )}
    </ReportSectionState>
  );
}

/** How much people changed the text they were given on this step, when they finished any. */
function TaskPostEdit({
  words,
  step,
  unit,
}: {
  words: TaskWords;
  step: ReportStep;
  unit: ReportUnit;
}) {
  const intl = useIntl();
  const bands = words.postEditBands?.[step] ?? {};
  const total = Object.values(bands).reduce((sum, units) => sum + (units ?? 0), 0);
  if (total === 0) return null;
  return (
    <ReportSection
      title={intl.formatMessage(postEditBandsTableMessages.postEditTitle)}
      description={intl.formatMessage(postEditBandsTableMessages.postEditDetail, {
        unit: unitLabel(intl, unit),
      })}
    >
      <PostEditBandsTable bands={bands} total={total} />
    </ReportSection>
  );
}

function TaskCards({
  data,
  words,
  step,
}: {
  data: TaskFigures;
  words: TaskWords;
  step: ReportStep;
}) {
  const intl = useIntl();
  const totals = words.totals[step];
  const languages = new Set(
    words.rows.filter((row) => row.step === step).map((row) => row.targetLocale),
  ).size;
  // The task's approved share is a snapshot of its own strings sent for review.
  const review = words.totals.review;
  const estimate = data.estimate;
  // Nothing could be priced: every unit has no rate, or the only priced lines are hourly with no
  // time estimate, so the cost is not $0 but unknown.
  const nothingPriced =
    estimate !== null &&
    estimate.totals.units > 0 &&
    Number(estimate.totals.costUsd) === 0 &&
    (estimate.totals.unpricedUnits === estimate.totals.units ||
      estimate.rows.every((row) => row.pricing === "none" || row.unestimated));
  // The task's cost by step, when it has work at both: "$12.86 translation · No rate review".
  const stepCosts = estimate
    ? REPORT_STEPS.flatMap((costStep) => {
        const lines = estimate.rows.filter((row) => row.step === costStep);
        const fees = estimate.fixedFees.filter((fee) => fee.step === costStep);
        if (lines.length === 0 && fees.length === 0) return [];
        // A line counts as priced only when it gave a cost: an hourly line with no time estimate
        // gives none.
        const priced =
          lines.some((row) => row.pricing !== "none" && row.costUsd !== null) || fees.length > 0;
        const cost =
          lines.reduce((sum, row) => sum + Number(row.costUsd ?? 0), 0) +
          fees.reduce((sum, fee) => sum + Number(fee.amountUsd), 0);
        return [
          intl.formatMessage(messages.stepCost, {
            step: stepLabel(intl, costStep),
            amount: !priced ? (
              intl.formatMessage(messages.noRate)
            ) : lines.length > 0 ? (
              <EstimatedUsd key={costStep} value={cost.toFixed(8)} />
            ) : (
              formatUsd(intl, cost.toFixed(8))
            ),
          }),
        ];
      })
    : [];
  const costNote =
    estimate?.totals.incomplete || data.stillToCome?.incomplete
      ? intl.formatMessage(messages.incomplete)
      : data.stillToCome && !nothingPriced
        ? intl.formatMessage(messages.stillToCome, {
            amount: <EstimatedUsd key="stillToCome" value={data.stillToCome.amountUsd} />,
          })
        : null;
  const costDetail = (
    <>
      {stepCosts.length > 1 ? intl.formatList(stepCosts, { type: "unit" }) : null}
      {stepCosts.length > 1 && costNote ? " · " : null}
      {costNote}
    </>
  );
  return (
    <StatGroup>
      <Stat
        label={intl.formatMessage(
          step === "review" ? messages.unitsToReview : messages.unitsToTranslate,
          { unit: unitLabel(intl, data.unit) },
        )}
        value={formatCount(intl, totals.arrived)}
        detail={intl.formatMessage(messages.unitsDetail, {
          source: formatCount(intl, totals.source),
          languages: intl.formatMessage(messages.languagesCount, { count: languages }),
        })}
      />
      <Stat
        label={intl.formatMessage(messages.finished)}
        value={formatCount(intl, totals.arrivedDone)}
        hint={intl.formatMessage(messages.finishedDetail, { step: stepLabel(intl, step) })}
      />
      <Stat
        featured
        label={intl.formatMessage(messages.progress)}
        value={
          totals.arrived > 0 ? formatShare(intl, totals.arrivedDone / totals.arrived) : <NoValue />
        }
        hint={intl.formatMessage(messages.progressDetail)}
      />
      <Stat
        label={intl.formatMessage(messages.approved)}
        value={
          review.arrived > 0 ? formatShare(intl, review.arrivedDone / review.arrived) : <NoValue />
        }
        hint={intl.formatMessage(messages.approvedDetail)}
      />
      {estimate ? (
        <Stat
          label={intl.formatMessage(messages.estimatedCost)}
          value={
            nothingPriced ? (
              intl.formatMessage(messages.notPriced)
            ) : (
              <EstimatedUsd value={estimate.totals.costUsd} />
            )
          }
          detail={costDetail}
        />
      ) : null}
    </StatGroup>
  );
}

type AnalysisRow = WordRow & {
  weighted: number | null;
  costUsd: string | null;
  fixed: boolean;
  /** The rate that priced the row, as the estimate shows it: "$0.04 / word", "No rate", "Fixed fee". */
  rate: string | null;
  /** An hourly line with no time estimate on the task, so the row's cost is missing. */
  unestimated: boolean;
};

/** The step's rows by language, with the estimate's rate, weighted units and cost beside them. */
function analysisRows(
  intl: Intl,
  data: TaskFigures,
  words: TaskWords,
  step: ReportStep,
): AnalysisRow[] {
  return words.rows
    .filter((row) => row.step === step)
    .map((row) => {
      const priced = data.estimate?.rows.filter(
        (line) => line.targetLocale === row.targetLocale && line.step === step,
      );
      const weighted = priced?.reduce<number | null>(
        (sum, line) => (line.weighted === null ? sum : (sum ?? 0) + line.weighted),
        null,
      );
      const cost = priced?.reduce<number | null>(
        (sum, line) => (line.costUsd === null ? sum : (sum ?? 0) + Number(line.costUsd)),
        null,
      );
      return {
        ...row,
        weighted: weighted ?? null,
        costUsd: cost === null || cost === undefined ? null : cost.toFixed(8),
        // Its step has a fixed fee for the whole task, listed below the table.
        fixed: Boolean(priced?.some((line) => line.pricing === "fixed")),
        rate: priced?.[0] ? rateText(intl, priced[0]) : null,
        unestimated: Boolean(priced?.some((line) => line.unestimated)),
      };
    });
}

function MatchAnalysis({
  data,
  words,
  step,
  state,
}: {
  data: TaskFigures;
  words: TaskWords;
  step: ReportStep;
  state: TaskAnalysisState | undefined;
}) {
  const intl = useIntl();
  const rows = analysisRows(intl, data, words, step);
  if (rows.length === 0) {
    const outcome = analysisOutcome(words, step, state);
    return (
      <ReportEmpty
        description={intl.formatMessage(
          outcome === "counting"
            ? messages.counting
            : outcome === "failed"
              ? messages.countingFailed
              : messages.noWords,
        )}
      />
    );
  }
  const bandTotals: BandCounts = {};
  for (const row of rows)
    for (const [bucket, units] of Object.entries(row.bands))
      bandTotals[bucket as keyof BandCounts] =
        (bandTotals[bucket as keyof BandCounts] ?? 0) + units;
  const money = data.estimate !== null;
  const sum = (pick: (row: AnalysisRow) => number) =>
    rows.reduce((total, row) => total + pick(row), 0);
  const uncounted = words.totals[step].uncounted;
  const fees = data.estimate?.fixedFees.filter((fee) => fee.step === step) ?? [];
  // The step's own totals: the estimate's cover the whole task.
  const weightedTotal = rows.some((row) => row.weighted !== null)
    ? sum((row) => row.weighted ?? 0)
    : null;
  const costTotal =
    rows.some((row) => row.costUsd !== null) || fees.length > 0
      ? sum((row) => Number(row.costUsd ?? 0)) +
        fees.reduce((total, fee) => total + Number(fee.amountUsd), 0)
      : null;
  const notes = [
    ...fees.map((fee) =>
      intl.formatMessage(messages.fixedFeeNote, { amount: formatUsd(intl, fee.amountUsd) }),
    ),
    ...(rows.some((row) => row.unestimated) ? [intl.formatMessage(messages.noEstimateNote)] : []),
    ...(data.unit === "characters" || data.unit === "characters_with_spaces"
      ? [intl.formatMessage(reportSectionMessages.charactersNote)]
      : []),
    ...(uncounted > 0 && data.unit !== "strings"
      ? [intl.formatMessage(reportSectionMessages.notCounted, { count: uncounted })]
      : []),
    ...(state?.incomplete ? [intl.formatMessage(messages.bandsMissing)] : []),
  ];
  return (
    <Rows spacing="1.5u">
      <MatchBandTable
        label={intl.formatMessage(messages.tableLabel)}
        rows={rows}
        rowKey={(row) => `${row.targetLocale}:${row.step}`}
        bands={visibleBands(bandTotals)}
        leading={[
          {
            key: "language",
            header: intl.formatMessage(messages.languageColumn),
            cell: (row) => row.targetLocale,
          },
        ]}
        trailing={[
          {
            key: "total",
            header: intl.formatMessage(messages.totalColumn),
            cell: (row) => formatCount(intl, row.total),
            numeric: true,
          },
          {
            key: "finished",
            header: intl.formatMessage(messages.finishedColumn),
            cell: (row) => formatCount(intl, row.finished),
            numeric: true,
          },
          ...(money
            ? [
                {
                  key: "rate",
                  header: intl.formatMessage(messages.rateColumn),
                  cell: (row: AnalysisRow) => row.rate ?? intl.formatMessage(messages.noRate),
                  numeric: true,
                  muted: true,
                },
                {
                  key: "weighted",
                  header: intl.formatMessage(messages.weightedColumn),
                  cell: (row: AnalysisRow) =>
                    row.weighted === null ? <NoValue /> : formatCount(intl, row.weighted),
                  numeric: true,
                },
                {
                  key: "cost",
                  header: intl.formatMessage(messages.costColumn),
                  cell: (row: AnalysisRow) =>
                    row.fixed && row.costUsd === null ? (
                      intl.formatMessage(messages.fixedFeeCell)
                    ) : (
                      <EstimatedUsd value={row.costUsd} />
                    ),
                  numeric: true,
                },
              ]
            : []),
        ]}
        totals={{
          bands: bandTotals,
          trailing: [
            formatCount(
              intl,
              sum((row) => row.total),
            ),
            formatCount(
              intl,
              sum((row) => row.finished),
            ),
            ...(money
              ? [
                  null,
                  weightedTotal === null ? <NoValue /> : formatCount(intl, weightedTotal),
                  costTotal === null ? (
                    intl.formatMessage(messages.notPriced)
                  ) : (
                    <EstimatedUsd key="cost" value={costTotal.toFixed(8)} />
                  ),
                ]
              : []),
          ],
        }}
      />
      {notes.length ? (
        <Text size="small" tone="subtle">
          {notes.join(" ")}
        </Text>
      ) : null}
    </Rows>
  );
}

const entryKey = (entry: TaskTimeEntry) => entry.id;

function TimeSection({
  financial,
  data,
  reloading,
  renderLogTimeDialog,
  renderEditTimeDialog,
}: Pick<Parameters<typeof TaskReport>[0], "renderLogTimeDialog" | "renderEditTimeDialog"> & {
  financial: boolean;
  data: TaskFigures;
  /** Figures are being read again or failed to, so a form opened now would start from old ones. */
  reloading: boolean;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const [logging, setLogging] = useState(false);
  const [editing, setEditing] = useState<TaskTimeEntry | null>(null);
  const { time } = data;
  const deletedRow = useRemovedRow(time.entries, entryKey);
  return (
    <ReportSection
      title={intl.formatMessage(messages.timeLogged)}
      description={intl.formatMessage(messages.timeSummary, {
        duration: formatDuration(intl, time.minutes),
        people: intl.formatMessage(messages.peopleCount, { count: time.people }),
      })}
      actions={
        data.canLogTime ? (
          <>
            {done.markAt()}
            <Button onClick={() => setLogging(true)}>{intl.formatMessage(messages.logTime)}</Button>
          </>
        ) : null
      }
    >
      {deletedRow.rows.length === 0 ? (
        <ReportEmpty description={intl.formatMessage(messages.noTime)} />
      ) : (
        <Table
          density="compact"
          stackBelow="small"
          rowHover
          aria-label={intl.formatMessage(messages.timeLabel)}
        >
          <TableHeader>
            <TableRow>
              <TableHead>{intl.formatMessage(messages.dayColumn)}</TableHead>
              <TableHead>{intl.formatMessage(messages.personColumn)}</TableHead>
              <TableHead>{intl.formatMessage(messages.stepColumn)}</TableHead>
              <TableHead>{intl.formatMessage(messages.languageColumn)}</TableHead>
              <TableHead numeric>{intl.formatMessage(messages.timeColumn)}</TableHead>
              <TableHead>{intl.formatMessage(messages.noteColumn)}</TableHead>
              <TableHead hideLabel>{intl.formatMessage(messages.actionsColumn)}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {deletedRow.rows.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell>{utcDay(intl, entry.workDate)}</TableCell>
                <TableCell label={intl.formatMessage(messages.personColumn)}>
                  {entry.person ?? <NoValue />}
                </TableCell>
                <TableCell label={intl.formatMessage(messages.stepColumn)}>
                  {stepLabel(intl, entry.step as ReportStep)}
                </TableCell>
                <TableCell label={intl.formatMessage(messages.languageColumn)}>
                  <Language locale={entry.targetLocale} />
                </TableCell>
                <TableCell label={intl.formatMessage(messages.timeColumn)} numeric>
                  {formatDuration(intl, entry.minutes)}
                </TableCell>
                <TableCell
                  label={intl.formatMessage(messages.noteColumn)}
                  maxWidth="medium"
                  overflow="truncate"
                  tone="subtle"
                >
                  {entry.note}
                </TableCell>
                <TableCell align="end">
                  {deletedRow.markAt(entry.id) ?? done.markAt(entry.id)}
                  {entry.canEdit && !deletedRow.markAt(entry.id) && !done.markAt(entry.id) ? (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={intl.formatMessage(messages.editTimeLabel, {
                        day: utcDay(intl, entry.workDate),
                      })}
                      disabled={reloading}
                      onClick={() => setEditing(entry)}
                    >
                      {intl.formatMessage(messages.edit)}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {/* Roles that cannot see what work costs see only their own entries. */}
      {!financial && time.minutes > 0 ? (
        <Text size="small" tone="subtle">
          {intl.formatMessage(messages.ownTimeOnly)}
        </Text>
      ) : null}
      {logging
        ? renderLogTimeDialog({
            task: data.task,
            onSaved: () => done.show(intl.formatMessage(doneMarkMessages.added)),
            onClose: () => setLogging(false),
          })
        : null}
      {editing
        ? renderEditTimeDialog({
            entry: editing,
            onSaved: () => done.show(intl.formatMessage(doneMarkMessages.saved), editing.id),
            onDeleted: () =>
              deletedRow.remove(editing, intl.formatMessage(doneMarkMessages.deleted)),
            onClose: () => setEditing(null),
          })
        : null}
    </ReportSection>
  );
}

function PricingSection({
  pricing,
  canEdit,
  ended,
  reloading,
  renderPricingDialog,
}: Pick<Parameters<typeof TaskReport>[0], "renderPricingDialog"> & {
  pricing: TaskStepPricing[];
  canEdit: boolean;
  /** The task has ended, so nothing about its pricing can change. */
  ended: boolean;
  /** Figures are being read again or failed to, so a form opened now would start from old ones. */
  reloading: boolean;
}) {
  const intl = useIntl();
  const savedMark = useDoneMark();
  const [editing, setEditing] = useState<TaskStepPricing | null>(null);
  const none = <NoValue />;
  return (
    <ReportSection
      title={intl.formatMessage(messages.pricing)}
      description={intl.formatMessage(messages.pricingDetail)}
    >
      <Table
        stickyFirstColumn
        density="compact"
        rowHover
        aria-label={intl.formatMessage(messages.pricingLabel)}
      >
        <TableHeader>
          <TableRow>
            <TableHead>{intl.formatMessage(messages.stepColumn)}</TableHead>
            <TableHead>{intl.formatMessage(messages.rateCardColumn)}</TableHead>
            <TableHead numeric>{intl.formatMessage(messages.estimateColumn)}</TableHead>
            <TableHead numeric>{intl.formatMessage(messages.feeColumn)}</TableHead>
            <TableHead hideLabel>{intl.formatMessage(messages.actionsColumn)}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pricing.map((row) => (
            <TableRow key={row.step}>
              <TableCell>{stepLabel(intl, row.step)}</TableCell>
              <TableCell>
                {row.rateCardName && row.pricedAt
                  ? intl.formatMessage(messages.pricedCard, {
                      card: row.rateCardName,
                      date: utcDay(intl, row.pricedAt),
                    })
                  : none}
              </TableCell>
              <TableCell numeric>
                {row.estimatedMinutes === null ? none : formatDuration(intl, row.estimatedMinutes)}
              </TableCell>
              <TableCell numeric>
                {row.overrideUsd === null ? none : formatUsd(intl, row.overrideUsd)}
              </TableCell>
              <TableCell align="end">
                {savedMark.markAt(row.step) ??
                  (row.locked ? (
                    <Text tagName="span" size="small" tone="subtle">
                      {intl.formatMessage(ended ? messages.ended : messages.locked)}
                    </Text>
                  ) : canEdit ? (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={intl.formatMessage(messages.setPricingLabel, {
                        step: stepLabel(intl, row.step),
                      })}
                      disabled={reloading}
                      onClick={() => setEditing(row)}
                    >
                      {intl.formatMessage(messages.setPricing)}
                    </Button>
                  ) : null)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {editing
        ? renderPricingDialog({
            pricing: editing,
            onSaved: () => savedMark.show(intl.formatMessage(doneMarkMessages.saved), editing.step),
            onClose: () => setEditing(null),
          })
        : null}
    </ReportSection>
  );
}
