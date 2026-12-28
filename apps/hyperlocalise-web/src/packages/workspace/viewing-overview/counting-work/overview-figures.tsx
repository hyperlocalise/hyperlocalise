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
import { useState, type ReactNode } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { Card, CardContent } from "@/components/ui/card";
import { Box } from "@/components/ui/layout/box";
import { Sparkline } from "@/components/ui/sparkline";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { TypographyP } from "@/components/ui/typography";

import {
  dailySeriesDays,
  type OverviewMetricSeries,
  type WorkspaceOverviewSnapshot,
} from "../overview";
import { countDueAssignments } from "../overview-format";
import type { OverviewAdaptiveState, OverviewMode } from "../overview-mode";
import { overviewPageMessages as messages } from "../overview-page.messages";
import { overviewStateMessages as stateMessages } from "../overview-state.messages";
import { calendarDay } from "@/lib/time-zone/calendar-day";
import { formatDay } from "@/lib/time-zone/format-timestamp";

type OverviewMetric = {
  key: string;
  label: string;
  value: number;
  detail: string;
  series?: readonly number[];
};

function DailySparkline({ label, series }: { label: string; series: readonly number[] }) {
  const intl = useIntl();
  const days = dailySeriesDays(undefined, series.length).map((day) =>
    formatDay(calendarDay(day, "UTC"), intl),
  );
  return (
    <Sparkline
      shape="bars"
      values={series}
      ends={[days[0] ?? "", days.at(-1) ?? ""]}
      label={intl.formatMessage(messages.sparklineChartAriaLabel, {
        metric: label,
        values: intl.formatList(
          series.map((value) => intl.formatNumber(value)),
          { type: "unit" },
        ),
      })}
      pointLabels={series.map((value, index) =>
        intl.formatMessage(messages.sparklineBarTooltip, {
          date: days[index] ?? "",
          count: intl.formatNumber(value),
        }),
      )}
    />
  );
}

/** A week with nothing in it gets no chart: its 0 says it all. */
function chartSeries(metric: OverviewMetricSeries) {
  return metric.count > 0 ? metric.series : undefined;
}

/** The numbers of the whole workspace. */
export function teamMetrics({
  overview,
  adaptive,
  automationsVisible,
  queriesEnabled,
  intl,
}: {
  overview: WorkspaceOverviewSnapshot;
  adaptive: OverviewAdaptiveState;
  automationsVisible: boolean;
  queriesEnabled: boolean;
  intl: IntlShape;
}): OverviewMetric[] {
  const { jobs, translations, automations, issues } = overview.metrics;
  const isSetup = adaptive.mode.kind === "setup";
  const lastSevenDays = intl.formatMessage(messages.lastSevenDays);
  const metrics: OverviewMetric[] = [
    {
      key: "jobs",
      label: intl.formatMessage(messages.jobsMetric),
      value: jobs.count,
      detail: lastSevenDays,
      series: chartSeries(jobs),
    },
    {
      key: "translations",
      label: intl.formatMessage(messages.translationsMetric),
      value: translations.count,
      detail: lastSevenDays,
      series: chartSeries(translations),
    },
  ];

  if (automationsVisible) {
    const total = automations?.total ?? 0;
    const paused = automations?.paused ?? 0;
    const failed = adaptive.summary?.failedAutomations ?? 0;
    const runsSucceeded =
      adaptive.mode.kind === "caught_up" &&
      overview.automations.length > 0 &&
      overview.automations.every((run) => run.status === "succeeded");
    metrics.push({
      key: "automations",
      label: intl.formatMessage(messages.automationsMetric),
      value: total,
      detail:
        total === 0
          ? intl.formatMessage(stateMessages.noWorkflows)
          : failed > 0
            ? intl.formatMessage(stateMessages.failedRuns, { count: failed })
            : paused > 0
              ? intl.formatMessage(messages.pausedCount, { count: paused })
              : intl.formatMessage(
                  runsSucceeded ? stateMessages.allRunsSucceeded : stateMessages.allActive,
                ),
    });
  }

  if (queriesEnabled) {
    const resolved = adaptive.summary?.resolvedIssues ?? 0;
    metrics.push({
      key: "queries",
      label: intl.formatMessage(messages.issuesMetric),
      value: issues.open,
      detail:
        issues.p1 > 0
          ? intl.formatMessage(messages.p1Count, { count: issues.p1 })
          : issues.open > 0
            ? intl.formatMessage(stateMessages.noP1)
            : resolved > 0
              ? intl.formatMessage(stateMessages.resolvedThisWeek, { count: resolved })
              : intl.formatMessage(
                  isSetup ? stateMessages.noQuestions : stateMessages.noOpenQueries,
                ),
    });
  }
  return metrics;
}

/** The numbers of the reader's own work. */
export function personalMetrics(
  mode: Extract<OverviewMode, { kind: "personal" }>,
  adaptive: OverviewAdaptiveState,
  queriesEnabled: boolean,
  intl: IntlShape,
): OverviewMetric[] {
  const personal = adaptive.personal.data;
  const lastSevenDays = intl.formatMessage(messages.lastSevenDays);
  const metrics: OverviewMetric[] = [];
  if (personal) {
    metrics.push({
      key: "jobs-completed",
      label: intl.formatMessage(stateMessages.jobsCompletedMetric),
      value: personal.jobsCompleted.count,
      detail: lastSevenDays,
      series: chartSeries(personal.jobsCompleted),
    });
    if (personal.wordsTranslated) {
      metrics.push({
        key: "words-translated",
        label: intl.formatMessage(stateMessages.wordsTranslatedMetric),
        value: personal.wordsTranslated.count,
        detail: lastSevenDays,
        series: chartSeries(personal.wordsTranslated),
      });
    }
  }
  if (!mode.isPartial && !mode.isCapped && !mode.isOutdated) {
    const { overdue, dueToday } = countDueAssignments(mode.assignments, adaptive.now, intl);
    metrics.push({
      key: "assigned",
      label: intl.formatMessage(stateMessages.assignedMetric),
      value: mode.assignments.length,
      detail:
        overdue > 0
          ? intl.formatMessage(stateMessages.assignedOverdue, { count: overdue })
          : dueToday > 0
            ? intl.formatMessage(stateMessages.assignedDueToday, { count: dueToday })
            : intl.formatMessage(stateMessages.assignedNoneDue),
    });
  }
  if (personal && queriesEnabled) {
    metrics.push({
      key: "queries",
      label: intl.formatMessage(messages.issuesMetric),
      value: personal.waitingCount,
      detail: intl.formatMessage(
        personal.waitingCount > 0 ? stateMessages.awaitingReplies : stateMessages.noReplies,
      ),
    });
  }
  return metrics;
}

export function OverviewFigures({
  metrics,
  background,
  isLoading,
  isError,
  loadingLabel,
  errorMessage,
}: {
  metrics: readonly OverviewMetric[];
  /** A picture that fills the space behind the numbers. */
  background?: ReactNode;
  isLoading: boolean;
  isError: boolean;
  loadingLabel: string;
  errorMessage: string;
}) {
  const intl = useIntl();
  // Fade in only when values replace the skeleton, not when cached data renders straight away.
  const [revealOnLoad] = useState(isLoading);
  return (
    <section
      className="relative overflow-clip rounded-2xl border border-border p-3"
      aria-busy={isLoading || undefined}
      aria-label={isLoading ? loadingLabel : undefined}
    >
      {background}
      <Box position="relative">
        {isLoading ? (
          <StatGroupSkeleton variant="cards" charts details count={Math.max(metrics.length, 1)} />
        ) : isError || metrics.length === 0 ? (
          <Card size="sm">
            <CardContent>
              <TypographyP size="small" tone="subtle">
                {errorMessage}
              </TypographyP>
            </CardContent>
          </Card>
        ) : (
          <Box entrance={revealOnLoad ? "fade" : undefined}>
            <StatGroup variant="cards">
              {metrics.map(({ key, label, value, detail, series }) => (
                <Stat
                  key={key}
                  label={label}
                  value={intl.formatNumber(value)}
                  detail={detail}
                  chart={series ? <DailySparkline label={label} series={series} /> : undefined}
                />
              ))}
            </StatGroup>
          </Box>
        )}
      </Box>
    </section>
  );
}
