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
import { NumberSource } from "@/components/ui/estimate";
import { NoValue } from "@/components/ui/no-value";
import { useState } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { rateText } from "@/packages/reports/pricing-work/rate-text";
import type { QuoteDetails, QuoteSender } from "@/packages/reports/pricing-work/quote-document";
import { REPORT_STEPS, type RateBasis } from "@/packages/reports/measuring-work/report-units";
import { MATCH_BUCKETS, type MatchBucket } from "@/packages/reports/measuring-work/match-bands";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { costEstimateTabMessages as messages } from "./cost-estimate-tab.messages";
import { MatchBandTable, visibleBands } from "@/packages/reports/showing-figures/match-band-table";
import { QuoteDialog } from "@/packages/reports/pricing-work/quote-dialog";
import { quoteDialogMessages as quoteMessages } from "@/packages/reports/pricing-work/quote-dialog.messages";
import {
  formatCount,
  formatShare,
  formatUsd,
  stepLabel,
  unitLabel,
} from "@/packages/reports/showing-figures/report-format";
import { ReportEmpty, ReportSectionState } from "@/packages/reports/showing-figures/report-section";
import { DownloadCsvButton } from "@/packages/reports/showing-figures/download-csv-button";
import { Stat, StatGroup } from "@/components/ui/stat";
import type {
  CostEstimateReport,
  CostEstimateRow,
  PricedBy,
} from "@/packages/reports/pricing-work/cost-estimate";
import type { ReportFile, TrackedReportRead } from "@/packages/reports/showing-figures/report-read";
import type { ReportView } from "@/packages/reports/filtering-reports/report-dates";
import type { ReportsUrlState } from "@/packages/reports/filtering-reports/reports-url-state";
import { UnitSwitch } from "@/packages/reports/showing-figures/unit-switch";

type Intl = ReturnType<typeof useIntl>;

const BASIS_NOUN = {
  word: messages.basis_word,
  character: messages.basis_character,
  character_with_spaces: messages.basis_character_with_spaces,
  hour: messages.basis_hour,
} satisfies Record<RateBasis, unknown>;

const PRICED_BY = {
  task: messages.pricedBy_task,
  budget: messages.pricedBy_budget,
  chosen: messages.pricedBy_chosen,
} satisfies Record<PricedBy, unknown>;

/** Which card applies to a row, and why that one: "Agency B · budget". */
function pricedByText(
  intl: Intl,
  row: Pick<CostEstimateRow, "pricing" | "pricedBy" | "rateCardName">,
) {
  if (row.pricing === "fixed") return <NoValue />;
  if (!row.rateCardName) return intl.formatMessage(messages.noRateCard);
  return intl.formatMessage(messages.pricedByCell, {
    card: row.rateCardName,
    sources: intl.formatList(row.pricedBy.map((source) => intl.formatMessage(PRICED_BY[source]))),
  });
}

/** Languages without a rate, by the card that has no line for them (null: no card at all). */
function unratedByCard(rows: CostEstimateRow[]) {
  const byCard = new Map<string | null, Set<string>>();
  for (const row of rows) {
    if (row.pricing !== "none") continue;
    const languages = byCard.get(row.rateCardName) ?? new Set<string>();
    languages.add(row.targetLocale);
    byCard.set(row.rateCardName, languages);
  }
  return [...byCard].map(([card, languages]) => ({ card, languages: [...languages] }));
}

/** The shares a single set of rates pays per band, when every priced row agrees on them. */
function sharedPercentages(rows: CostEstimateRow[]) {
  const priced = rows.filter((row) => row.pricing === "rate" && row.basis !== "hour");
  if (priced.length === 0) return null;
  const key = (row: CostEstimateRow) =>
    MATCH_BUCKETS.map((bucket) => row.percentages?.[bucket] ?? 100).join(",");
  return priced.every((row) => key(row) === key(priced[0])) ? priced[0].percentages : null;
}

/** The Cost estimate report: what chosen tasks, or a whole project, would cost, and a quote of it. */
export function CostEstimateTab({
  quoteSender,
  view,
  estimate,
  onDownload,
  onDownloadQuote,
  onChange,
}: {
  quoteSender: QuoteSender;
  view: ReportView;
  estimate: TrackedReportRead<CostEstimateReport>;
  /** Fetches the table as CSV, with the filters on screen. */
  onDownload: () => Promise<ReportFile>;
  /** Fetches the estimate as a quote in an Excel workbook. */
  onDownloadQuote: (quote: QuoteDetails) => Promise<ReportFile>;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  const [quoting, setQuoting] = useState(false);
  const refused = estimate.isError && Boolean(estimate.isRefused);
  // A quote is made only from figures on screen: not another choice's, nor any this person may no longer see.
  const quotable = refused || estimate.isPlaceholderData ? undefined : estimate.data;
  // Closed for good, so that a later reload does not bring the dialog back by itself.
  if (refused && quoting) setQuoting(false);
  const wholeProject = view.state.jobIds.length === 0 && Boolean(view.state.projectId);
  if (view.state.jobIds.length === 0 && !wholeProject)
    return (
      <ReportEmpty
        title={intl.formatMessage(messages.chooseTasksTitle)}
        description={intl.formatMessage(messages.chooseTasksDescription)}
      />
    );
  return (
    <Rows spacing="3u">
      {wholeProject ? (
        <Text size="small" tone="subtle">
          {intl.formatMessage(messages.wholeProjectNote)}
        </Text>
      ) : null}
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
      >
        <UnitSwitch value={view.state.unit} onChange={(unit) => onChange({ unit })} />
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          <Button variant="outline" size="sm" disabled={!quotable} onClick={() => setQuoting(true)}>
            {intl.formatMessage(quoteMessages.openQuote)}
          </Button>
          <DownloadCsvButton download={onDownload} />
        </Row>
      </Row>
      {quoting && !refused ? (
        <QuoteDialog
          sender={quoteSender}
          estimate={quotable}
          today={view.today}
          onDownload={onDownloadQuote}
          onClose={() => setQuoting(false)}
        />
      ) : null}
      <ReportSectionState query={estimate} skeletonHeight={90}>
        {(data) => (
          <EstimateBody
            data={data}
            unitName={unitLabel(intl, data.unit)}
            wholeProject={wholeProject}
          />
        )}
      </ReportSectionState>
    </Rows>
  );
}

function EstimateBody({
  data,
  unitName,
  wholeProject,
}: {
  data: CostEstimateReport;
  unitName: string;
  /** The estimate covers one whole project, not chosen tasks. */
  wholeProject: boolean;
}) {
  const intl = useIntl();
  const { totals } = data;
  const bands = visibleBands(totals.bands);
  const percentages = sharedPercentages(data.rows);
  const unrated = unratedByCard(data.rows);
  // The cards that priced work: the one chosen here is only the last resort.
  const pricingCards = new Set(
    data.rows.flatMap((row) =>
      row.pricing === "rate" && row.rateCardName ? [row.rateCardName] : [],
    ),
  );
  // What the estimate covers, by step, so "words in this estimate" is not read as words to translate.
  const unitsByStep = REPORT_STEPS.map((step) => ({
    step,
    units: data.rows.filter((row) => row.step === step).reduce((sum, row) => sum + row.units, 0),
  })).filter((entry) => entry.units > 0);
  const scopeDetail = intl.formatMessage(messages.unitsDetail, {
    tasks: wholeProject
      ? intl.formatMessage(messages.wholeProjectCount)
      : intl.formatMessage(messages.tasksCount, { count: totals.tasks }),
    languages: intl.formatMessage(messages.languagesCount, { count: totals.languages }),
  });
  // Nothing could be priced: no rate anywhere, or only hourly lines with no time estimate.
  const nothingPriced =
    totals.units > 0 &&
    Number(totals.costUsd) === 0 &&
    (totals.unpricedUnits === totals.units ||
      data.rows.every((row) => row.pricing === "none" || row.unestimated));
  const costDetail = totals.incomplete
    ? intl.formatMessage(messages.incomplete)
    : pricingCards.size > 1
      ? intl.formatMessage(messages.estimatedCostCards, { count: pricingCards.size })
      : pricingCards.size === 1
        ? intl.formatMessage(messages.estimatedCostDetail, { card: [...pricingCards][0] })
        : intl.formatMessage(messages.estimatedCostNoCard);
  return (
    <>
      <StatGroup>
        <Stat
          label={intl.formatMessage(messages.unitsInEstimate, { unit: unitName })}
          value={formatCount(intl, totals.units)}
          detail={
            unitsByStep.length > 1
              ? `${intl.formatList(
                  unitsByStep.map((entry) =>
                    intl.formatMessage(messages.unitsForStep, {
                      step: stepLabel(intl, entry.step),
                      units: formatCount(intl, entry.units),
                    }),
                  ),
                  { type: "unit" },
                )} · ${scopeDetail}`
              : scopeDetail
          }
        />
        {totals.weighted !== null && totals.weightedBasis ? (
          <Stat
            label={intl.formatMessage(messages.weighted, {
              basis: intl.formatMessage(BASIS_NOUN[totals.weightedBasis]),
            })}
            value={formatCount(intl, totals.weighted)}
            hint={intl.formatMessage(messages.weightedDetail)}
          />
        ) : null}
        <Stat
          featured
          label={intl.formatMessage(messages.estimatedCost)}
          value={
            nothingPriced ? (
              intl.formatMessage(messages.notPriced)
            ) : (
              <EstimatedUsd value={totals.costUsd} />
            )
          }
          detail={
            nothingPriced ? costDetail : <NumberSource kind="estimated">{costDetail}</NumberSource>
          }
        />
        <Stat
          label={intl.formatMessage(messages.memorySavings)}
          value={
            totals.memorySavings === null ? <NoValue /> : formatShare(intl, totals.memorySavings)
          }
          hint={intl.formatMessage(messages.memorySavingsDetail)}
        />
      </StatGroup>
      <MatchBandTable
        label={intl.formatMessage(messages.tableLabel)}
        rows={data.rows}
        rowKey={(row) =>
          `${row.targetLocale}:${row.step}:${row.pricing}:${row.rateCardName}:${row.rateId}`
        }
        bands={bands}
        beforeRows={
          percentages
            ? {
                label: intl.formatMessage(messages.paidAt),
                bands: Object.fromEntries(
                  bands.map((bucket: MatchBucket) => [
                    bucket,
                    intl.formatNumber(
                      (percentages[bucket === "unavailable" ? "new" : bucket] ?? 100) / 100,
                      { style: "percent" },
                    ),
                  ]),
                ),
              }
            : undefined
        }
        leading={[
          {
            key: "language",
            header: intl.formatMessage(messages.languageColumn),
            cell: (row) => row.targetLocale,
          },
          {
            key: "step",
            header: intl.formatMessage(messages.stepColumn),
            cell: (row: CostEstimateRow) => stepLabel(intl, row.step),
            muted: true,
          },
        ]}
        trailing={[
          {
            key: "units",
            header: unitName,
            cell: (row) => formatCount(intl, row.units),
            numeric: true,
          },
          {
            key: "weighted",
            header: intl.formatMessage(messages.weightedColumn),
            cell: (row) => (row.weighted === null ? <NoValue /> : formatCount(intl, row.weighted)),
            numeric: true,
          },
          {
            key: "rate",
            header: intl.formatMessage(messages.rateColumn),
            cell: (row) => rateText(intl, row),
            numeric: true,
            muted: true,
          },
          {
            key: "pricedBy",
            header: intl.formatMessage(messages.pricedByColumn),
            cell: (row) => pricedByText(intl, row),
            muted: true,
          },
          {
            key: "cost",
            header: intl.formatMessage(messages.costColumn),
            cell: (row) =>
              row.unestimated && row.costUsd === null ? (
                intl.formatMessage(messages.noEstimate)
              ) : (
                <EstimatedUsd value={row.costUsd} />
              ),
            numeric: true,
          },
        ]}
        totals={{
          bands: totals.bands,
          trailing: [
            formatCount(intl, totals.units),
            totals.weighted === null ? null : formatCount(intl, totals.weighted),
            null,
            null,
            <EstimatedUsd key="cost" value={totals.costUsd} />,
          ],
        }}
      />
      {data.fixedFees.length ? (
        <Rows spacing="0.5u" textSize="small">
          <Text weight="medium" size="inherit">
            {intl.formatMessage(messages.fixedFees)}
          </Text>
          <List tone="subtle" spacing="0.25u">
            {data.fixedFees.map((fee) => (
              <ListItem key={`${fee.jobId}:${fee.step}`}>
                {fee.jobTitle} · {stepLabel(intl, fee.step)} · {formatUsd(intl, fee.amountUsd)}
              </ListItem>
            ))}
          </List>
        </Rows>
      ) : null}
      <Rows spacing="0.5u" textSize="small" textTone="subtle">
        {unrated.map(({ card, languages }) => (
          <Text size="inherit" key={card === null ? "none" : `card:${card}`}>
            {card
              ? intl.formatMessage(messages.noRateNote, {
                  languages: intl.formatList(languages),
                  count: languages.length,
                  card,
                })
              : intl.formatMessage(messages.noCardNote, {
                  languages: intl.formatList(languages),
                  count: languages.length,
                })}
          </Text>
        ))}
        {data.fixedFeesLeftOut > 0 ? (
          <Text size="inherit">
            {intl.formatMessage(messages.fixedFeesLeftOut, { count: data.fixedFeesLeftOut })}
          </Text>
        ) : null}
        {data.rows.some((row) => row.unestimated) ? (
          <Text size="inherit">{intl.formatMessage(messages.unestimatedNote)}</Text>
        ) : null}
        {totals.uncounted > 0 ? (
          <Text size="inherit">
            {intl.formatMessage(messages.uncountedNote, { count: totals.uncounted })}
          </Text>
        ) : null}
        {data.rows.some((row) => row.ratePricing === "post_edit") ? (
          <Text size="inherit">{intl.formatMessage(messages.postEditNote)}</Text>
        ) : null}
        <Text size="inherit">{intl.formatMessage(messages.pricingOrder)}</Text>
      </Rows>
    </>
  );
}
