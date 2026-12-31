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
import { ForwardIcon } from "@/components/ui/app-icons";
import { Column } from "@/components/ui/layout/column";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { ClockIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { Meter, MeterSwatch, type MeterTone } from "@/components/ui/meter";

import type { WordProgressTotals } from "./project-overview-languages-model";
import { projectOverviewMessages as messages } from "./project-overview.messages";

const RING_SIZE = 132;
const RING_STROKE = 14;

/** Approved, then awaiting review, round one ring; the rest stays as the track. */
function WordProgressRing({ totals }: { totals: WordProgressTotals }) {
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const approvedLength = totals.total > 0 ? (totals.approved / totals.total) * circumference : 0;
  const awaitingLength =
    totals.total > 0 ? (totals.awaitingReview / totals.total) * circumference : 0;

  return (
    <div className="relative size-[132px] shrink-0">
      <svg
        viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
        className="size-full -rotate-90"
        aria-hidden
        focusable="false"
      >
        <circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={radius}
          fill="none"
          strokeWidth={RING_STROKE}
          className="stroke-muted"
        />
        {awaitingLength > 0 ? (
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={radius}
            fill="none"
            strokeWidth={RING_STROKE}
            strokeDasharray={`${awaitingLength} ${circumference}`}
            strokeDashoffset={-approvedLength}
            className="stroke-warning-solid transition-[stroke-dasharray,stroke-dashoffset] duration-progress ease-out-quint motion-reduce:transition-none"
          />
        ) : null}
        {approvedLength > 0 ? (
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={radius}
            fill="none"
            strokeWidth={RING_STROKE}
            strokeDasharray={`${approvedLength} ${circumference}`}
            className="stroke-success-solid transition-[stroke-dasharray] duration-progress ease-out-quint motion-reduce:transition-none"
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <Text tagName="span" size="xxlarge" weight="semibold" numeric="tabular">
          <FormattedMessage
            {...messages.percentValue}
            values={{ percent: totals.translatedPercent }}
          />
        </Text>
        <Text tagName="span" size="xsmall" weight="medium" tone="subtle">
          <FormattedMessage {...messages.translatedLower} />
        </Text>
      </div>
    </div>
  );
}

function LegendRow({ tone, label, value }: { tone: MeterTone; label: string; value: number }) {
  const intl = useIntl();
  return (
    <Row spacing="1u" alignY="center">
      <MeterSwatch tone={tone} />
      <Text tagName="span" size="small" lineClamp={1} minWidth="0" flexSize="grow">
        {label}
      </Text>
      <Text tagName="span" size="small" weight="medium" numeric="tabular">
        {intl.formatNumber(value)}
      </Text>
    </Row>
  );
}

export type WordProgressState = "ready" | "loading" | "unavailable" | "refreshing";

export function ProjectOverviewWordProgress({
  totals,
  state,
  reportHref,
}: {
  totals: WordProgressTotals;
  state: WordProgressState;
  reportHref: string | null;
}) {
  const intl = useIntl();

  if (state === "loading") {
    return (
      <Rows spacing="2u" aria-busy>
        <Skeleton height={5} width={36} />
        <Row spacing="3u" alignY="center">
          <Skeleton shape="round" size={33} fixed />
          <Rows spacing="1.5u">
            <Skeleton height={3} width="full" />
            <Skeleton height={3} width="4/5" />
            <Skeleton height={3} width="5/6" />
          </Rows>
        </Row>
      </Rows>
    );
  }

  return (
    <Rows spacing="2u" tagName="section" aria-labelledby="project-overview-word-progress">
      <Row spacing="3u" align="spaceBetween" alignY="baseline">
        <Title tagName="h2" typographyRole="section-title" id="project-overview-word-progress">
          <FormattedMessage {...messages.wordProgress} />
        </Title>
        {reportHref && state === "ready" ? (
          <OrgNavLink
            href={reportHref}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <FormattedMessage {...messages.viewReport} />
            <ForwardIcon className="size-4" />
          </OrgNavLink>
        ) : null}
      </Row>
      {state === "ready" ? (
        <Row spacing="3u" alignY="center" wrap="wrap" constrainChildren={false}>
          <WordProgressRing totals={totals} />
          <Column minWidth="11rem" alignY="center">
            <Rows spacing="1.5u">
              <LegendRow
                tone="positive"
                label={intl.formatMessage(messages.legendApproved)}
                value={totals.approved}
              />
              <LegendRow
                tone="warning"
                label={intl.formatMessage(messages.legendAwaitingReview)}
                value={totals.awaitingReview}
              />
              <LegendRow
                tone="neutral"
                label={intl.formatMessage(messages.legendUntranslated)}
                value={totals.untranslated}
              />
            </Rows>
          </Column>
        </Row>
      ) : (
        <Row spacing="1u" alignY="center" role="status">
          <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
          <Text tagName="span" size="small" tone="subtle">
            <FormattedMessage
              {...(state === "refreshing"
                ? messages.wordProgressRefreshing
                : messages.wordProgressWaiting)}
            />
          </Text>
        </Row>
      )}
    </Rows>
  );
}

/** One stacked bar for narrow screens, where the ring would take the whole width. */
export function ProjectOverviewWordProgressBar({
  totals,
  reportHref,
}: {
  totals: WordProgressTotals;
  reportHref: string | null;
}) {
  const intl = useIntl();
  return (
    <Rows spacing="1u" tagName="section" aria-labelledby="project-overview-word-progress-bar">
      <Row spacing="3u" align="spaceBetween" alignY="baseline">
        <Title tagName="h2" typographyRole="card-title" id="project-overview-word-progress-bar">
          <FormattedMessage
            {...messages.percentTranslated}
            values={{ percent: totals.translatedPercent }}
          />
        </Title>
        {reportHref ? (
          <OrgNavLink
            href={reportHref}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary"
          >
            <FormattedMessage {...messages.viewReport} />
            <ForwardIcon className="size-3.5" />
          </OrgNavLink>
        ) : null}
      </Row>
      <Meter
        size="large"
        max={totals.total}
        label={intl.formatMessage(messages.wordProgressSummary, {
          approved: totals.approved,
          awaiting: totals.awaitingReview,
          untranslated: totals.untranslated,
        })}
        segments={[
          { value: totals.approved, tone: "positive" },
          { value: totals.awaitingReview, tone: "warning" },
        ]}
      />
      <Row spacing="1u" align="spaceBetween" alignY="center">
        <Text tagName="span" size="xsmall" tone="subtle">
          <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
            <MeterSwatch tone="positive" />
            <FormattedMessage
              {...messages.compactApproved}
              values={{ count: intl.formatNumber(totals.approved) }}
            />
          </Row>
        </Text>
        <Text tagName="span" size="xsmall" tone="subtle">
          <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
            <MeterSwatch tone="warning" />
            <FormattedMessage
              {...messages.compactInReview}
              values={{ count: intl.formatNumber(totals.awaitingReview) }}
            />
          </Row>
        </Text>
        <Text tagName="span" size="xsmall" tone="subtle">
          <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
            <MeterSwatch tone="neutral" />
            <FormattedMessage
              {...messages.compactLeft}
              values={{ count: intl.formatNumber(totals.untranslated) }}
            />
          </Row>
        </Text>
      </Row>
    </Rows>
  );
}
