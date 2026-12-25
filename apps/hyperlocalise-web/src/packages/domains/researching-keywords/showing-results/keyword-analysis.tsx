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
import { useMemo, type ReactNode } from "react";
import { toJS } from "mobx";
import { Line, LineChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Badge } from "@/components/ui/badge";
import { NumberSource } from "@/components/ui/estimate";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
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
  // Recharts freezes the data it is given, and MobX throws when an observable array is frozen.
  const history = useMemo(() => toJS(keyword?.monthlySearches ?? []), [keyword]);
  return (
    <Rows tagName="aside" spacing="2u" minWidth="0" aria-label={t(messages.serp)}>
      <Box tagName="section" borderRadius="medium" border="standard" padding="2u">
        <Title tagName="h3" typographyRole="row-title">
          {t(messages.trends)}
        </Title>
        <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="0.5u">
          {keyword?.keyword ?? t(messages.chooseKeyword)}
        </Box>
        {history.length ? (
          <>
            <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="1u">
              {history[0]?.month} – {history.at(-1)?.month}
            </Box>
            <Box paddingTop="2u">
              <ChartContainer
                config={{ volume: { label: t(shared.columnVolume), color: "var(--primary)" } }}
              >
                <LineChart
                  data={history}
                  accessibilityLayer
                  margin={{ left: 0, right: 12, top: 8, bottom: 0 }}
                >
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="month"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(month: string) =>
                      intl.formatDate(new Date(`${month}-01T00:00:00Z`), {
                        month: "short",
                        timeZone: "UTC",
                      })
                    }
                    minTickGap={24}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={42}
                    tickFormatter={(value: number) =>
                      intl.formatNumber(value, { notation: "compact" })
                    }
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Line
                    dataKey="volume"
                    type="linear"
                    stroke="var(--color-volume)"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ChartContainer>
            </Box>
            {sample ? null : (
              <Box paddingTop="1u">
                <NumberSource kind="estimated">{t(messages.trendsSource)}</NumberSource>
              </Box>
            )}
          </>
        ) : (
          <p className="flex min-h-40 items-center text-sm text-muted-foreground">
            {t(messages.noTrend)}
          </p>
        )}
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
          <Box tagName="p" padding="2u" textSize="small" textTone="subtle">
            {t(shared.serpLoading)}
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
