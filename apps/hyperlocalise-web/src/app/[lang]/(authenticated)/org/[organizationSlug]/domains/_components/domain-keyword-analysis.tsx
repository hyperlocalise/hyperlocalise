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
import { useMemo } from "react";
import { toJS } from "mobx";
import { Line, LineChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Badge } from "@/components/ui/badge";
import type { KeywordIdea, SerpResult } from "@/lib/domains/research-prototype";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { keywordScreenMessages as messages } from "./domain-keyword-screen.messages";
import { domainKeywordsViewMessages as shared } from "./domain-keywords-view.messages";

export function DomainKeywordAnalysis({
  keyword,
  results,
  loading = false,
}: {
  keyword: KeywordIdea | null;
  results: SerpResult[];
  loading?: boolean;
}) {
  const intl = useIntl();
  const t = intl.formatMessage;
  // Recharts freezes the data it is given, and MobX throws when an observable array is frozen.
  const history = useMemo(() => toJS(keyword?.monthlySearches ?? []), [keyword]);
  return (
    <Rows tagName="aside" spacing="2u" minWidth="0" aria-label={t(messages.serp)}>
      <Box tagName="section" borderRadius="medium" border="standard" padding="2u">
        <Title tagName="h3" size="xxsmall">
          {t(messages.trends)}
        </Title>
        <p className="mt-1 text-xs text-muted-foreground">
          {keyword?.keyword ?? t(messages.chooseKeyword)}
        </p>
        {history.length ? (
          <>
            <p className="mt-2 text-xs text-muted-foreground">
              {history[0]?.month} – {history.at(-1)?.month}
            </p>
            <ChartContainer
              className="mt-4 h-52 w-full"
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
          </>
        ) : (
          <p className="flex min-h-40 items-center text-sm text-muted-foreground">
            {t(messages.noTrend)}
          </p>
        )}
      </Box>
      <Box tagName="section" borderRadius="medium" border="standard">
        <Box display="flex" flexDirection="column" spacing="1u" border="bottom" padding="2u">
          <Rows spacing="0.5u">
            <Title tagName="h3" size="xxsmall">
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
          <p className="p-4 text-sm text-muted-foreground">{t(shared.serpLoading)}</p>
        ) : results.length ? (
          <ol className="divide-y divide-border px-4">
            {results.map((result) => (
              <Box tagName="li" key={result.url} display="flex" spacing="1.5u" paddingY="2u">
                <span className="pt-0.5 text-xs tabular-nums text-muted-foreground">
                  {result.position}
                </span>
                <Box minWidth="0">
                  <a
                    href={result.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {result.title}
                  </a>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {new URL(result.url).hostname}
                  </p>
                  {result.isOwn ? (
                    <Badge variant="outline" className="mt-2">
                      {t(shared.ownResult)}
                    </Badge>
                  ) : null}
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {result.snippet}
                  </p>
                </Box>
              </Box>
            ))}
          </ol>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">{t(shared.serpEmpty)}</p>
        )}
      </Box>
    </Rows>
  );
}
