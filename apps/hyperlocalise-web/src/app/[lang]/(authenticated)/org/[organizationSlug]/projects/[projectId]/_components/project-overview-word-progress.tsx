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
import { ArrowRightIcon, ClockIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import type { WordProgressTotals } from "./project-overview-languages-model";
import { projectOverviewMessages as messages } from "./project-overview.messages";

export const APPROVED_TONE_CLASS = "bg-success-solid";
export const AWAITING_TONE_CLASS = "bg-primary-solid";
export const UNTRANSLATED_TONE_CLASS = "bg-muted-foreground/25";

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
            className="stroke-primary-solid transition-[stroke-dasharray,stroke-dashoffset] duration-500 ease-out-quint"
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
            className="stroke-success-solid transition-[stroke-dasharray] duration-500 ease-out-quint"
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <Text tagName="span" size="xxlarge" weight="bold" className="tabular-nums">
          <FormattedMessage
            {...messages.percentValue}
            values={{ percent: totals.translatedPercent }}
          />
        </Text>
        <Text tagName="span" size="xsmall" tone="subtle">
          <FormattedMessage {...messages.translatedLower} />
        </Text>
      </div>
    </div>
  );
}

function LegendRow({
  toneClassName,
  label,
  value,
}: {
  toneClassName: string;
  label: string;
  value: number;
}) {
  const intl = useIntl();
  return (
    <Row spacing="1u" alignY="center">
      <span className={cn("size-2 shrink-0 rounded-[2px]", toneClassName)} aria-hidden />
      <Text tagName="span" size="small" lineClamp={1} className="min-w-0 flex-1">
        {label}
      </Text>
      <Text tagName="span" size="small" weight="bold" className="tabular-nums">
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
        <Skeleton className="h-5 w-36" />
        <Row spacing="3u" alignY="center">
          <Skeleton className="size-[132px] shrink-0 rounded-full" />
          <Rows spacing="1.5u">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-5/6" />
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
          <Link
            href={reportHref}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <FormattedMessage {...messages.viewReport} />
            <ArrowRightIcon className="size-3.5" />
          </Link>
        ) : null}
      </Row>
      {state === "ready" ? (
        <div className="flex flex-wrap items-center gap-6">
          <WordProgressRing totals={totals} />
          <div className="min-w-44 flex-1">
            <Rows spacing="1.5u">
              <LegendRow
                toneClassName={APPROVED_TONE_CLASS}
                label={intl.formatMessage(messages.legendApproved)}
                value={totals.approved}
              />
              <LegendRow
                toneClassName={AWAITING_TONE_CLASS}
                label={intl.formatMessage(messages.legendAwaitingReview)}
                value={totals.awaitingReview}
              />
              <LegendRow
                toneClassName={UNTRANSLATED_TONE_CLASS}
                label={intl.formatMessage(messages.legendUntranslated)}
                value={totals.untranslated}
              />
            </Rows>
          </div>
        </div>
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
  const share = (value: number) => (totals.total > 0 ? (value / totals.total) * 100 : 0);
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
          <Link
            href={reportHref}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary"
          >
            <FormattedMessage {...messages.viewReport} />
            <ArrowRightIcon className="size-3.5" />
          </Link>
        ) : null}
      </Row>
      <div
        role="img"
        aria-label={intl.formatMessage(messages.wordProgressSummary, {
          approved: totals.approved,
          awaiting: totals.awaitingReview,
          untranslated: totals.untranslated,
        })}
        className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <span className={APPROVED_TONE_CLASS} style={{ width: `${share(totals.approved)}%` }} />
        <span
          className={AWAITING_TONE_CLASS}
          style={{ width: `${share(totals.awaitingReview)}%` }}
        />
      </div>
      <Row spacing="1u" align="spaceBetween" alignY="center">
        <Text
          tagName="span"
          size="xsmall"
          tone="subtle"
          className="inline-flex items-center gap-1.5"
        >
          <span className={cn("size-1.5 rounded-[2px]", APPROVED_TONE_CLASS)} aria-hidden />
          <FormattedMessage
            {...messages.compactApproved}
            values={{ count: intl.formatNumber(totals.approved) }}
          />
        </Text>
        <Text
          tagName="span"
          size="xsmall"
          tone="subtle"
          className="inline-flex items-center gap-1.5"
        >
          <span className={cn("size-1.5 rounded-[2px]", AWAITING_TONE_CLASS)} aria-hidden />
          <FormattedMessage
            {...messages.compactInReview}
            values={{ count: intl.formatNumber(totals.awaitingReview) }}
          />
        </Text>
        <Text
          tagName="span"
          size="xsmall"
          tone="subtle"
          className="inline-flex items-center gap-1.5"
        >
          <span className={cn("size-1.5 rounded-[2px]", UNTRANSLATED_TONE_CLASS)} aria-hidden />
          <FormattedMessage
            {...messages.compactLeft}
            values={{ count: intl.formatNumber(totals.untranslated) }}
          />
        </Text>
      </Row>
    </Rows>
  );
}
