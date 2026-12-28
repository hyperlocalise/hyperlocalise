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
import type { ReactNode } from "react";
import { Estimate, NumberSource } from "@/components/ui/estimate";
import { NoValue } from "@/components/ui/no-value";
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { StatGroup } from "@/components/ui/stat";
import { TypographyP } from "@/components/ui/typography";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

import { domainMetricMessages as messages } from "./domain-metric.messages";
import { DomainOverviewTables } from "./domain-overview-tables";
import { domainOverviewMessages as overviewMessages } from "./domain-overview.messages";
import type { DomainRankings } from "./domain-research";
import { DomainStat } from "./domain-stat";
import type { DomainMetricPoint } from "./metric-history";

/** What was measured for a domain in one market, at one moment. */
export type DomainSnapshot = DomainRankings & {
  capturedAt: string;
  organicKeywordCount: number;
  organicEtv: number;
  top10Count: number;
  trackedCount: number;
};

/** The figures that are known without a snapshot. */
export type DomainFigures = {
  /** Visits from search, estimated. Null when nothing is known yet. */
  traffic: number | null;
  keywordCount: number | null;
  trackedCount: number;
  aiMentions: number;
};

type Figure = "traffic" | "keywords" | "tracked" | "aiMentions";

/** A domain's main figures, and the keywords and pages that bring it the most visits. */
export function DomainOverview({
  figures,
  snapshot,
  history,
  sampleRankings,
  onRefresh,
  isRefreshing = false,
  failed = false,
}: {
  figures: DomainFigures;
  /** Null until someone captures the market. */
  snapshot: DomainSnapshot | null;
  history?: Partial<Record<Figure, readonly DomainMetricPoint[]>>;
  /** Shown instead of a snapshot for a preview domain, with a line that says so. */
  sampleRankings?: DomainRankings;
  /** Left out for people who may not capture a new snapshot. */
  onRefresh?: () => void;
  isRefreshing?: boolean;
  /** The snapshot did not load, or a new one was not captured. */
  failed?: boolean;
}) {
  const intl = useIntl();
  const traffic = snapshot ? snapshot.organicEtv : figures.traffic;
  const keywordCount = snapshot ? snapshot.organicKeywordCount : figures.keywordCount;
  const metrics: { key: Figure; label: string; value: ReactNode; source?: ReactNode }[] = [
    {
      key: "traffic",
      label: intl.formatMessage(messages.traffic),
      value:
        traffic === null ? (
          <NoValue />
        ) : (
          <Estimate value={traffic} format={{ notation: "compact" }} />
        ),
      source: snapshot ? (
        <NumberSource kind="estimated">
          <FormattedMessage {...overviewMessages.trafficSource} />
        </NumberSource>
      ) : undefined,
    },
    {
      key: "keywords",
      label: intl.formatMessage(messages.keywords),
      value: keywordCount === null ? <NoValue /> : intl.formatNumber(keywordCount),
    },
    {
      key: "tracked",
      label: intl.formatMessage(snapshot ? overviewMessages.top10 : messages.tracked),
      value: intl.formatNumber(snapshot ? snapshot.top10Count : figures.trackedCount),
    },
    {
      key: "aiMentions",
      label: intl.formatMessage(snapshot ? messages.tracked : messages.aiMentions),
      value: intl.formatNumber(snapshot ? snapshot.trackedCount : figures.aiMentions),
    },
  ];

  return (
    <Box display="grid" spacing="3u">
      <StatGroup>
        {metrics.map((metric) => (
          <DomainStat
            key={metric.key}
            label={metric.label}
            value={metric.value}
            source={metric.source}
            history={history?.[metric.key]}
          />
        ))}
      </StatGroup>
      {!sampleRankings ? (
        <Box tagName="section" display="grid" spacing="1.5u">
          <Row
            spacing="1.5u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
          >
            <TypographyP size="small" tone="subtle">
              {snapshot ? (
                <FormattedMessage
                  {...overviewMessages.capturedAt}
                  values={{ date: formatFullDay(snapshot.capturedAt, intl) }}
                />
              ) : (
                <FormattedMessage {...overviewMessages.noSnapshot} />
              )}
            </TypographyP>
            {onRefresh ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                pending={isRefreshing}
                pendingLabel={<FormattedMessage {...overviewMessages.refreshing} />}
                onClick={onRefresh}
              >
                <ArrowClockwiseIcon data-icon="inline-start" />
                <FormattedMessage {...overviewMessages.refresh} />
              </Button>
            ) : null}
          </Row>
          {failed ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...overviewMessages.loadError} />
            </TypographyP>
          ) : null}
          {snapshot ? <DomainOverviewTables overview={snapshot} /> : null}
        </Box>
      ) : (
        <>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.sampleData} />
          </TypographyP>
          <DomainOverviewTables overview={sampleRankings} sample />
        </>
      )}
    </Box>
  );
}
