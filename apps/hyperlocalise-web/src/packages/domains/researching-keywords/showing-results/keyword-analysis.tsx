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
import { useIntl } from "react-intl";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { ChartEmpty } from "@/components/ui/chart-state";
import { NumberSource } from "@/components/ui/estimate";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LineChart } from "@/components/ui/line-chart";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Text, Title } from "@/components/ui/typography";

import type { KeywordIdea, SerpResult } from "../keyword-idea";
import { keywordResearchMessages as shared } from "../keyword-research.messages";
import { keywordScreenMessages as messages } from "../keyword-screen.messages";

export function KeywordAnalysis({
  keyword,
  sample = false,
  results,
  loading = false,
  failure,
}: {
  keyword: KeywordIdea | null;
  /** The numbers are made up for a preview domain, so nobody estimated them. */
  sample?: boolean;
  results: SerpResult[];
  loading?: boolean;
  /** Says that the search results did not load, in their place. */
  failure?: ReactNode;
}) {
  const intl = useIntl();
  const t = intl.formatMessage;
  const history = keyword?.monthlySearches ?? [];
  const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);
  const fullMonth = { month: "long", year: "numeric", timeZone: "UTC" } as const;
  const [first, last] = [history[0], history.at(-1)];
  return (
    <Rows tagName="aside" spacing="2u" minWidth="0" aria-label={t(messages.serp)}>
      <Box tagName="section" borderRadius="medium" border="standard" padding="2u">
        <Title tagName="h3" typographyRole="row-title">
          {t(messages.trends)}
        </Title>
        <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="0.5u">
          {keyword?.keyword ?? t(messages.chooseKeyword)}
        </Box>
        {first && last && history.length > 1 ? (
          <>
            <Box paddingTop="2u">
              <LineChart
                label={t(messages.trendsChart, {
                  period: intl.formatDateTimeRange(
                    monthDate(first.month),
                    monthDate(last.month),
                    fullMonth,
                  ),
                })}
                name={t(shared.columnVolume)}
                estimated={!sample}
                points={history.map(({ month, volume }) => ({
                  label: intl.formatDate(monthDate(month), { month: "short", timeZone: "UTC" }),
                  // oxlint-disable-next-line hyperlocalise/one-date-look -- A month without a day.
                  title: intl.formatDate(monthDate(month), fullMonth),
                  value: volume,
                }))}
              />
            </Box>
            {sample ? null : (
              <Box paddingTop="1u">
                <NumberSource kind="estimated">{t(messages.trendsSource)}</NumberSource>
              </Box>
            )}
          </>
        ) : keyword ? (
          <ChartEmpty title={t(messages.noTrend)} />
        ) : null}
      </Box>
      <Box tagName="section" borderRadius="medium" border="standard">
        <Box display="flex" flexDirection="column" spacing="1u" border="bottom" padding="2u">
          <Rows spacing="0.25u">
            <Title tagName="h3" typographyRole="row-title">
              {t(messages.serp)}
            </Title>
            <Text breakBehavior="word" size="small" tone="subtle">
              {keyword?.keyword ?? t(messages.chooseKeyword)}
            </Text>
          </Rows>
          <Text size="xsmall" tone="subtle">
            {t(messages.organicResults, { count: results.length })}
          </Text>
        </Box>
        {loading ? (
          <Box paddingX="1u">
            <LoadingRows label={t(shared.serpLoading)} rows={5} density="two-lines" icon />
          </Box>
        ) : failure ? (
          <Box padding="2u">{failure}</Box>
        ) : results.length ? (
          <Box paddingX="2u">
            <Rows tagName="ol" role="list" spacing="0" dividers>
              {results.map((result) => (
                <Box tagName="li" key={result.url} display="flex" spacing="1.5u" paddingY="2u">
                  <Box
                    tagName="span"
                    paddingTop="0.25u"
                    textSize="xsmall"
                    textNumeric="tabular"
                    textTone="subtle"
                  >
                    {result.position}
                  </Box>
                  <Box minWidth="0">
                    <a
                      href={result.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {result.title}
                    </a>
                    <Box paddingTop="0.5u">
                      <Text tagName="p" size="xsmall" tone="subtle" lineClamp={1}>
                        {new URL(result.url).hostname}
                      </Text>
                    </Box>
                    {result.isOwn ? (
                      <Box paddingTop="1u">
                        <Badge variant="outline">{t(shared.ownResult)}</Badge>
                      </Box>
                    ) : null}
                    <Box paddingTop="1u">
                      <Text tagName="p" size="xsmall" tone="subtle" lineHeight="relaxed">
                        {result.snippet}
                      </Text>
                    </Box>
                  </Box>
                </Box>
              ))}
            </Rows>
          </Box>
        ) : (
          <Box tagName="p" padding="2u" textSize="small" textTone="subtle">
            {t(shared.serpEmpty)}
          </Box>
        )}
      </Box>
    </Rows>
  );
}
