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
import { useId } from "react";
import { Rows } from "@/components/ui/layout/rows";
import { RankedBars } from "@/components/ui/ranked-bars";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { FormattedMessage, useIntl } from "react-intl";

import { Grid } from "@/components/ui/layout/grid";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text, Title } from "@/components/ui/typography";

import { domainBrandMessages as messages } from "./domain-brand.messages";
import type { AiEngine, BrandCompetitor } from "./domain-research";
import { DomainResearchEmpty } from "./domain-research-empty";
import { aiEngineName } from "./naming-engines/ai-engine-name";

const ENGINES: AiEngine[] = ["chatgpt", "claude", "gemini", "perplexity"];

const SENTIMENT_STATUS = {
  positive: "done",
  mixed: "problem",
  negative: "failed",
} satisfies Record<BrandCompetitor["sentiment"], StatusKind>;

function sentimentMessage(sentiment: BrandCompetitor["sentiment"]) {
  switch (sentiment) {
    case "positive":
      return messages.sentimentPositive;
    case "mixed":
      return messages.sentimentMixed;
    case "negative":
      return messages.sentimentNegative;
  }
}

/** How often AI assistants name the brand, and how it compares with its competitors. */
export function DomainBrand({
  engineMentions,
  competitors,
}: {
  /** The share of answers that name the brand, from 0 to 100. Null when nobody has measured it. */
  engineMentions: Record<AiEngine, number> | null;
  competitors: readonly BrandCompetitor[];
}) {
  const intl = useIntl();
  const id = useId();

  if (!engineMentions) {
    return (
      <DomainResearchEmpty
        title={<FormattedMessage {...messages.notMeasuredTitle} />}
        description={<FormattedMessage {...messages.notMeasuredDescription} />}
      />
    );
  }

  return (
    <Grid columns={{ base: 1, large: 2 }} spacingX="4u" spacingY="3u">
      <Rows tagName="section" spacing="1.5u" aria-labelledby={`${id}-engines`}>
        <Rows spacing="0.5u">
          <Title tagName="h2" typographyRole="section-title" id={`${id}-engines`}>
            <FormattedMessage {...messages.enginesHeading} />
          </Title>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.enginesDescription} />
          </Text>
        </Rows>
        <RankedBars
          label={intl.formatMessage(messages.enginesHeading)}
          rows={ENGINES.toSorted((a, b) => engineMentions[b] - engineMentions[a]).map((engine) => ({
            key: engine,
            label: aiEngineName(intl, engine),
            value: engineMentions[engine],
            valueLabel: intl.formatNumber(engineMentions[engine] / 100, { style: "percent" }),
          }))}
        />
      </Rows>

      {competitors.length > 0 ? (
        <Rows tagName="section" spacing="1.5u">
          <Rows spacing="0.5u">
            <Title tagName="h2" typographyRole="section-title" id={`${id}-competitors`}>
              <FormattedMessage {...messages.competitorsTable} />
            </Title>
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.competitorsDescription} />
            </Text>
          </Rows>
          <Table
            stickyFirstColumn
            frame="outline"
            layout="fixed"
            aria-labelledby={`${id}-competitors`}
          >
            <TableHeader background="muted">
              <TableRow>
                <TableHead>
                  <FormattedMessage {...messages.columnCompetitor} />
                </TableHead>
                <TableHead numeric width="narrow">
                  <FormattedMessage {...messages.columnMentions} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...messages.columnSentiment} />
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {competitors
                .toSorted((a, b) => b.mentions - a.mentions)
                .map((row) => (
                  <TableRow key={row.id}>
                    <TableRowHeader overflow="truncate">{row.name}</TableRowHeader>
                    <TableCell numeric tone="subtle">
                      {intl.formatNumber(row.mentions)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={SENTIMENT_STATUS[row.sentiment]}>
                        <FormattedMessage {...sentimentMessage(row.sentiment)} />
                      </StatusBadge>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </Rows>
      ) : null}
    </Grid>
  );
}
