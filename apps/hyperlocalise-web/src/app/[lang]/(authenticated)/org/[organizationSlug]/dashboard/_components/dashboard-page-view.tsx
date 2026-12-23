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
import Image from "next/image";
import Link from "next/link";
import { Sparkline } from "@/components/ui/sparkline";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { CaretRightIcon, ChatCircleIcon, SquaresFourIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import {
  dailySeriesDays,
  type OverviewActivityItem,
  type OverviewAutomationItem,
  type OverviewBoardItem,
  type OverviewMetricSeries,
  type OverviewProjectItem,
  type WorkspaceOverviewSnapshot,
} from "@/lib/workspace/overview-snapshot-model";

import { OverviewConnectAgentCard } from "../../_components/overview/overview-connect-agent-card";
import { OverviewDeveloperResources } from "../../_components/overview/overview-developer-resources";
import { IssuePriorityIcon } from "../../_components/issue-detail/issue-priority-icon";
import { PageHeader } from "@/components/ui/page-header";
import { RelativeTime } from "@/components/ui/relative-time";
import { PageShell } from "@/components/ui/page-shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getJobTargetLocaleIds, type JobRow } from "../../jobs/_components/job-row";
import { jobDueDate } from "../../jobs/_components/jobs-view-helpers";
import { PROJECT_OVERVIEW_CALM_MESH_SRC } from "../../projects/[projectId]/_components/project-overview-mesh-stage";
import { ProjectAvatar } from "../../projects/_components/project-avatar";
import { projectsTableMessages } from "../../projects/_components/projects-table.messages";
import { recordRecentProjectVisit } from "../../projects/_components/recent-projects";
import { dashboardPageViewMessages } from "./dashboard-page-view.messages";
import type { OverviewLinkRenderer } from "./overview-action-row";
import { calendarDaysUntil, formatNextDelivery } from "./overview-format";
import { OverviewGreeting } from "./overview-greeting";
import { OverviewProjectProgress } from "./overview-project-progress";
import {
  OVERVIEW_ASSIGNMENT_LIMIT,
  type OverviewMode,
  type OverviewProgressState,
} from "./overview-state-model";
import {
  OverviewAssignmentRows,
  OverviewAttentionRows,
  OverviewSetupRows,
} from "./overview-state-rows";
import { overviewStateMessages as stateMessages } from "./overview-state.messages";
import { formatOverviewJobKind, formatOverviewTitle } from "./overview-titles";
import type { OverviewAdaptiveState } from "./use-overview-adaptive-state";

const PROGRESS_UNAVAILABLE: OverviewProgressState = { status: "unavailable" };
const OVERVIEW_LIST_CLASSES = "gap-0 divide-y divide-border rounded-xl border border-border";

const STATUS_INTENTS: Partial<Record<string, SemanticIntent>> = {
  succeeded: "success",
  failed: "destructive",
  running: "info",
  queued: "warning",
  waiting_for_review: "warning",
  cancelled: "warning",
  skipped: "warning",
};

const AUTOMATION_TRIGGER_SOURCE_MESSAGES = {
  manual: dashboardPageViewMessages.triggerManual,
  scheduled: dashboardPageViewMessages.triggerScheduled,
  github: dashboardPageViewMessages.triggerGithub,
  contentful: dashboardPageViewMessages.triggerContentful,
  source_upload: dashboardPageViewMessages.triggerSourceUpload,
  web_chat: dashboardPageViewMessages.triggerWebChat,
} as const;

export type OverviewSectionStatus = {
  isLoading?: boolean;
  isError?: boolean;
};

export type OverviewSectionStatuses = {
  metrics?: OverviewSectionStatus;
  activity?: OverviewSectionStatus;
  projects?: OverviewSectionStatus;
  board?: OverviewSectionStatus;
  automations?: OverviewSectionStatus;
};

function resolveSectionStatus(
  section: OverviewSectionStatus | undefined,
  fallbackLoading: boolean,
  fallbackError: boolean,
) {
  return {
    isLoading: section?.isLoading ?? fallbackLoading,
    isError: section?.isError ?? fallbackError,
  };
}

function defaultRenderLink({
  href,
  className,
  children,
  onClick,
  ariaLabel,
}: Parameters<OverviewLinkRenderer>[0]) {
  return (
    <Link href={href} className={className} onClick={onClick} aria-label={ariaLabel}>
      {children}
    </Link>
  );
}

function formatStatusLabel(status: string, intl: IntlShape) {
  switch (status) {
    case "queued":
      return intl.formatMessage(dashboardPageViewMessages.runStatusQueued);
    case "running":
      return intl.formatMessage(dashboardPageViewMessages.runStatusRunning);
    case "succeeded":
      return intl.formatMessage(dashboardPageViewMessages.runStatusSucceeded);
    case "failed":
      return intl.formatMessage(dashboardPageViewMessages.runStatusFailed);
    case "cancelled":
      return intl.formatMessage(dashboardPageViewMessages.runStatusCancelled);
    case "skipped":
      return intl.formatMessage(dashboardPageViewMessages.runStatusSkipped);
    case "waiting_for_review":
      return intl.formatMessage(dashboardPageViewMessages.jobStatusWaiting);
    default:
      return status.replaceAll("_", " ");
  }
}

function formatTriggerSource(triggerSource: string, intl: IntlShape) {
  const message =
    AUTOMATION_TRIGGER_SOURCE_MESSAGES[
      triggerSource as keyof typeof AUTOMATION_TRIGGER_SOURCE_MESSAGES
    ];
  return message ? intl.formatMessage(message) : triggerSource.replaceAll("_", " ");
}

function formatOverviewActivitySubtitle(item: OverviewActivityItem, intl: IntlShape) {
  if (item.kind === "automation") {
    return intl.formatMessage(dashboardPageViewMessages.automationActivityKind);
  }

  const projectName =
    item.projectName ?? intl.formatMessage(dashboardPageViewMessages.workspaceFallbackProject);
  const jobKindLabel = formatOverviewJobKind(item.jobKind, item.jobType, intl);
  return [projectName, jobKindLabel].filter(Boolean).join(" · ");
}

function DailySparkline({ label, series }: { label: string; series: readonly number[] }) {
  const intl = useIntl();
  const days = dailySeriesDays(undefined, series.length);
  return (
    <Sparkline
      shape="bars"
      values={series}
      label={intl.formatMessage(dashboardPageViewMessages.sparklineChartAriaLabel, {
        metric: label,
        values: series.map((value) => intl.formatNumber(value)).join(", "),
      })}
      pointLabels={series.map((value, index) => {
        const day = days[index];
        return intl.formatMessage(dashboardPageViewMessages.sparklineBarTooltip, {
          date: day
            ? intl.formatDate(day, { day: "numeric", month: "short", timeZone: "UTC" })
            : "",
          count: intl.formatNumber(value),
        });
      })}
    />
  );
}

function StatusPill({ status }: { status: string }) {
  const intl = useIntl();

  return (
    <Badge
      intent={STATUS_INTENTS[status] ?? "neutral"}
      appearance="muted"
      className="border-transparent capitalize"
    >
      {formatStatusLabel(status, intl)}
    </Badge>
  );
}

function OverviewSectionLabel({ children }: { children: string }) {
  return (
    <TypographyP size="small" weight="bold" tone="subtle" capitalization="uppercase">
      {children}
    </TypographyP>
  );
}

function OverviewSectionHeader({
  label,
  href,
  hrefLabel,
  renderLink,
}: {
  label: string;
  href: string;
  hrefLabel: string;
  renderLink: OverviewLinkRenderer;
}) {
  return (
    <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
      <OverviewSectionLabel>{label}</OverviewSectionLabel>
      {renderLink({
        href,
        className: "text-sm font-medium text-foreground hover:underline",
        children: hrefLabel,
      })}
    </Row>
  );
}

function OverviewFeed({
  isLoading,
  isError,
  isEmpty,
  emptyMessage,
  errorMessage,
  loadingLabel,
  children,
}: {
  isLoading?: boolean;
  isError?: boolean;
  isEmpty?: boolean;
  emptyMessage: string;
  errorMessage: string;
  loadingLabel: string;
  children: ReactNode;
}) {
  // Fade in only when content replaces a skeleton, not when cached data renders straight away.
  const [revealOnLoad] = useState(Boolean(isLoading));
  const revealClassName = revealOnLoad ? "fade-in-on-mount" : undefined;

  if (isLoading) {
    return (
      <Rows spacing="1.5u" aria-busy="true" aria-label={loadingLabel}>
        <Skeleton height={14} width="full" />
        <Skeleton height={14} width="full" />
        <Skeleton height={14} width="full" />
      </Rows>
    );
  }

  if (isError || isEmpty) {
    return (
      <div className={cn("rounded-xl border border-border px-4 py-5", revealClassName)}>
        <TypographyP size="small" tone="subtle">
          {isError ? errorMessage : emptyMessage}
        </TypographyP>
      </div>
    );
  }

  return (
    <div className={revealClassName}>
      <Rows spacing="1.5u">{children}</Rows>
    </div>
  );
}

type OverviewMetric = {
  key: string;
  label: string;
  value: number;
  detail: string;
  series?: readonly number[];
};

/** Bars have a minimum height, so a week with nothing in it gets no chart. */
function chartSeries(metric: OverviewMetricSeries) {
  return metric.count > 0 ? metric.series : undefined;
}

function teamMetrics({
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
  const lastSevenDays = intl.formatMessage(dashboardPageViewMessages.lastSevenDays);
  const metrics: OverviewMetric[] = [
    {
      key: "jobs",
      label: intl.formatMessage(dashboardPageViewMessages.jobsMetric),
      value: jobs.count,
      detail: lastSevenDays,
      series: chartSeries(jobs),
    },
    {
      key: "translations",
      label: intl.formatMessage(dashboardPageViewMessages.translationsMetric),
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
      label: intl.formatMessage(dashboardPageViewMessages.automationsMetric),
      value: total,
      detail:
        total === 0
          ? intl.formatMessage(stateMessages.noWorkflows)
          : failed > 0
            ? intl.formatMessage(stateMessages.failedRuns, { count: failed })
            : paused > 0
              ? intl.formatMessage(dashboardPageViewMessages.pausedCount, { count: paused })
              : intl.formatMessage(
                  runsSucceeded ? stateMessages.allRunsSucceeded : stateMessages.allActive,
                ),
    });
  }

  if (queriesEnabled) {
    const resolved = adaptive.summary?.resolvedIssues ?? 0;
    metrics.push({
      key: "queries",
      label: intl.formatMessage(dashboardPageViewMessages.issuesMetric),
      value: issues.open,
      detail:
        issues.p1 > 0
          ? intl.formatMessage(dashboardPageViewMessages.p1Count, { count: issues.p1 })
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

/** How many of the person's assignments are late, and how many are due later today. */
function countDueAssignments(assignments: readonly JobRow[], now: number, intl: IntlShape) {
  let overdue = 0;
  let dueToday = 0;
  for (const job of assignments) {
    const due = jobDueDate(job);
    if (!due || Number.isNaN(Date.parse(due))) continue;
    if (Date.parse(due) < now) overdue += 1;
    else if (calendarDaysUntil(due, now, intl) === 0) dueToday += 1;
  }
  return { overdue, dueToday };
}

function personalMetrics(
  mode: Extract<OverviewMode, { kind: "personal" }>,
  adaptive: OverviewAdaptiveState,
  queriesEnabled: boolean,
  intl: IntlShape,
): OverviewMetric[] {
  const personal = adaptive.personal.data;
  const lastSevenDays = intl.formatMessage(dashboardPageViewMessages.lastSevenDays);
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
      label: intl.formatMessage(dashboardPageViewMessages.issuesMetric),
      value: personal.waitingCount,
      detail: intl.formatMessage(
        personal.waitingCount > 0 ? stateMessages.awaitingReplies : stateMessages.noReplies,
      ),
    });
  }
  return metrics;
}

function OverviewMetricsTray({
  metrics,
  isLoading,
  isError,
  loadingLabel,
  errorMessage,
}: {
  metrics: readonly OverviewMetric[];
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
      <Image
        src={PROJECT_OVERVIEW_CALM_MESH_SRC}
        alt=""
        aria-hidden
        fill
        sizes="(min-width: 1280px) 72rem, 100vw"
        className="object-cover object-center"
        priority
      />
      <Box position="relative">
        {isLoading ? (
          <StatGroupSkeleton variant="cards" charts count={Math.max(metrics.length, 1)} />
        ) : isError || metrics.length === 0 ? (
          <Card size="sm">
            <CardContent>
              <TypographyP size="small" tone="subtle">
                {errorMessage}
              </TypographyP>
            </CardContent>
          </Card>
        ) : (
          <div className={revealOnLoad ? "fade-in-on-mount" : undefined}>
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
          </div>
        )}
      </Box>
    </section>
  );
}

function overviewSubtitle(mode: OverviewMode, now: number, intl: IntlShape): ReactNode {
  switch (mode.kind) {
    case "loading":
      return (
        <span
          aria-hidden
          className="inline-block h-4 w-64 max-w-full animate-pulse rounded-sm bg-muted align-middle"
        />
      );
    case "setup":
      return intl.formatMessage(stateMessages.setupSummary);
    case "caught_up":
      return intl.formatMessage(stateMessages.caughtUpSummary, { count: mode.languageCount });
    case "attention":
      return mode.projectCount === null
        ? intl.formatMessage(stateMessages.attentionSummary, { count: mode.risks.total })
        : intl.formatMessage(stateMessages.attentionSummaryInProjects, {
            items: intl.formatMessage(stateMessages.attentionCount, { count: mode.risks.total }),
            projects: intl.formatMessage(stateMessages.projectCount, { count: mode.projectCount }),
          });
    case "personal": {
      // Part of the work is unknown, so no total is given.
      if (mode.isPartial || mode.isCapped || mode.isOutdated) return null;
      const locales = [...new Set(mode.assignments.flatMap(getJobTargetLocaleIds))];
      const count = mode.assignments.length;
      const { overdue, dueToday } = countDueAssignments(mode.assignments, now, intl);
      return [
        locales.length === 0
          ? intl.formatMessage(stateMessages.personalSummary, { count })
          : locales.length === 1
            ? intl.formatMessage(stateMessages.personalSummaryLanguage, {
                count,
                language: formatLocaleDisplayName(intl, locales[0]!),
              })
            : intl.formatMessage(stateMessages.personalSummaryLanguages, {
                assignments: intl.formatMessage(stateMessages.assignmentCount, { count }),
                languages: intl.formatMessage(stateMessages.languageCount, {
                  count: locales.length,
                }),
              }),
        overdue > 0 ? intl.formatMessage(stateMessages.personalOverdue, { count: overdue }) : null,
        dueToday > 0
          ? intl.formatMessage(stateMessages.personalDueToday, { count: dueToday })
          : null,
      ]
        .filter(Boolean)
        .join(" ");
    }
    case "default": {
      if (!mode.work) return null;
      const { openJobCount, projectCount, nextDueAt } = mode.work;
      if (openJobCount === 0) return intl.formatMessage(stateMessages.openWorkNone);
      return [
        intl.formatMessage(stateMessages.openWork, {
          jobs: intl.formatMessage(stateMessages.openJobCount, { count: openJobCount }),
          projects: intl.formatMessage(stateMessages.projectCount, { count: projectCount }),
        }),
        nextDueAt ? formatNextDelivery(nextDueAt, now, intl) : null,
      ]
        .filter(Boolean)
        .join(" ");
    }
    default:
      return assertNever(mode);
  }
}

export function DashboardPageView({
  organizationSlug,
  overview,
  adaptive,
  automationsEnabled = false,
  queriesEnabled = true,
  canManageJobs = false,
  isLoading = false,
  isError = false,
  sectionStatus,
  onNewRequest,
  qaAttentionCard,
  slackConnectCard,
  renderLink = defaultRenderLink,
}: {
  organizationSlug: string;
  overview: WorkspaceOverviewSnapshot;
  adaptive: OverviewAdaptiveState;
  automationsEnabled?: boolean;
  queriesEnabled?: boolean;
  canManageJobs?: boolean;
  isLoading?: boolean;
  isError?: boolean;
  sectionStatus?: OverviewSectionStatuses;
  onNewRequest: () => void;
  qaAttentionCard?: ReactNode;
  slackConnectCard?: ReactNode;
  renderLink?: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const { mode, now } = adaptive;
  const orgHref = `/org/${organizationSlug}`;
  const metricsStatus = resolveSectionStatus(sectionStatus?.metrics, isLoading, isError);
  const automationsMetricVisible =
    automationsEnabled && (metricsStatus.isLoading || overview.metrics.automations !== null);
  const loadingLabel = intl.formatMessage(dashboardPageViewMessages.loadingWorkspaceOverview);
  const errorMessage = intl.formatMessage(dashboardPageViewMessages.overviewLoadError);
  const isPersonal = mode.kind === "personal";
  const isSetup = mode.kind === "setup";

  // Until the state is known, an empty list may still turn out to be a new workspace.
  const feedStatus = (section: OverviewSectionStatus | undefined, count: number) => {
    const status = resolveSectionStatus(section, isLoading, isError);
    return {
      isLoading: status.isLoading || (mode.kind === "loading" && count === 0 && !status.isError),
      isError: status.isError,
      isEmpty: count === 0,
      errorMessage,
      loadingLabel,
    };
  };

  const activitySection = (
    <div className="flex w-full min-w-0 flex-col gap-3 lg:w-[420px] lg:shrink-0">
      <OverviewSectionHeader
        label={intl.formatMessage(dashboardPageViewMessages.activityLabel)}
        href={`${orgHref}/jobs`}
        hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewJobs)}
        renderLink={renderLink}
      />
      <OverviewFeed
        {...feedStatus(sectionStatus?.activity, overview.activity.length)}
        emptyMessage={intl.formatMessage(dashboardPageViewMessages.activityEmpty)}
      >
        <ItemGroup className={OVERVIEW_LIST_CLASSES}>
          {overview.activity.map((item) => (
            <OverviewActivityRow key={item.id} item={item} renderLink={renderLink} />
          ))}
        </ItemGroup>
      </OverviewFeed>
    </div>
  );

  const projectsSection = (
    <Box
      display="flex"
      width="full"
      minWidth="0"
      flexSize="grow"
      flexDirection="column"
      spacing="1.5u"
    >
      <OverviewSectionHeader
        label={intl.formatMessage(dashboardPageViewMessages.projectsLabel)}
        href={`${orgHref}/projects`}
        hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewAll)}
        renderLink={renderLink}
      />
      <OverviewFeed
        {...feedStatus(sectionStatus?.projects, overview.projects.length)}
        emptyMessage={intl.formatMessage(dashboardPageViewMessages.projectsEmpty)}
      >
        <ItemGroup className={OVERVIEW_LIST_CLASSES}>
          {overview.projects.map((project) => (
            <OverviewProjectRow
              key={project.id}
              organizationSlug={organizationSlug}
              project={project}
              progress={adaptive.progressByProjectId.get(project.id) ?? PROGRESS_UNAVAILABLE}
              assignedCount={
                isPersonal
                  ? mode.assignments.filter((job) => job.projectId === project.id).length
                  : 0
              }
              showAwaitingLanguages={mode.kind === "attention"}
              now={now}
              renderLink={renderLink}
            />
          ))}
        </ItemGroup>
      </OverviewFeed>
    </Box>
  );

  const queriesSection =
    queriesEnabled && mode.kind !== "caught_up" ? (
      <Box
        display="flex"
        width="full"
        minWidth="0"
        flexSize="grow"
        flexDirection="column"
        spacing="1.5u"
      >
        <OverviewSectionHeader
          label={intl.formatMessage(dashboardPageViewMessages.boardLabel)}
          href={`${orgHref}/issues`}
          hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewBoard)}
          renderLink={renderLink}
        />
        <OverviewFeed
          {...feedStatus(sectionStatus?.board, overview.board.length)}
          emptyMessage={intl.formatMessage(dashboardPageViewMessages.boardEmpty)}
        >
          {overview.board.map((issue) => (
            <OverviewBoardRow key={issue.id} issue={issue} renderLink={renderLink} />
          ))}
        </OverviewFeed>
      </Box>
    ) : null;

  const automationsSection = automationsEnabled ? (
    <Box
      display="flex"
      width="full"
      minWidth="0"
      flexSize="grow"
      flexDirection="column"
      spacing="1.5u"
    >
      <OverviewSectionHeader
        label={intl.formatMessage(dashboardPageViewMessages.automationsLabel)}
        href={`${orgHref}/automations`}
        hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewAutomations)}
        renderLink={renderLink}
      />
      <OverviewFeed
        {...feedStatus(sectionStatus?.automations, overview.automations.length)}
        emptyMessage={intl.formatMessage(dashboardPageViewMessages.automationsEmpty)}
      >
        <ItemGroup className={OVERVIEW_LIST_CLASSES}>
          {overview.automations.map((run) => (
            <OverviewAutomationRow key={run.id} run={run} renderLink={renderLink} />
          ))}
        </ItemGroup>
      </OverviewFeed>
    </Box>
  ) : null;

  const waitingSection =
    isPersonal && queriesEnabled ? (
      <div className="flex w-full min-w-0 flex-col gap-3 lg:w-[500px] lg:shrink-0">
        <OverviewSectionHeader
          label={intl.formatMessage(stateMessages.waitingLabel)}
          href={`${orgHref}/issues`}
          hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewBoard)}
          renderLink={renderLink}
        />
        {adaptive.personal.isError && !adaptive.personal.data ? (
          <LoadError size="compact" title={errorMessage} onRetry={adaptive.retryPersonal} />
        ) : (
          <OverviewFeed
            isLoading={adaptive.personal.isLoading}
            isEmpty={!adaptive.personal.data?.waiting.length}
            emptyMessage={intl.formatMessage(stateMessages.waitingEmpty)}
            errorMessage={errorMessage}
            loadingLabel={loadingLabel}
          >
            {adaptive.personal.data?.waiting.map((issue) => (
              <OverviewBoardRow
                key={issue.id}
                issue={issue}
                askedName={issue.askedName}
                renderLink={renderLink}
              />
            ))}
          </OverviewFeed>
        )}
      </div>
    ) : null;

  return (
    <PageShell data-testid="page-dashboard">
      <PageHeader
        titleVisibility="visible"
        icon={SquaresFourIcon}
        title={intl.formatMessage(dashboardPageViewMessages.pageTitle)}
        description={overviewSubtitle(mode, now, intl)}
        actions={
          isSetup ? null : (
            <Button type="button" width="full-on-mobile" onClick={onNewRequest}>
              <ChatCircleIcon />
              <FormattedMessage {...dashboardPageViewMessages.newRequest} />
            </Button>
          )
        }
      />

      <Box position="relative">
        <OverviewGreeting adaptive={adaptive} />
        <OverviewMetricsTray
          metrics={
            isPersonal && !adaptive.personal.isLoading
              ? personalMetrics(mode, adaptive, queriesEnabled, intl)
              : teamMetrics({
                  overview,
                  adaptive,
                  automationsVisible: automationsMetricVisible,
                  queriesEnabled,
                  intl,
                })
          }
          isLoading={
            isPersonal
              ? adaptive.personal.isLoading
              : metricsStatus.isLoading || (mode.kind === "loading" && mode.holdMetrics)
          }
          isError={isPersonal ? false : metricsStatus.isError}
          loadingLabel={loadingLabel}
          errorMessage={errorMessage}
        />
      </Box>

      {mode.kind === "setup" ? (
        <>
          <Rows
            tagName="section"
            spacing="1.5u"
            aria-label={intl.formatMessage(stateMessages.setupLabel)}
          >
            <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
              <OverviewSectionLabel>
                {intl.formatMessage(stateMessages.setupLabel)}
              </OverviewSectionLabel>
              <TypographyP size="small" weight="medium" numeric="tabular">
                <FormattedMessage
                  {...stateMessages.setupProgress}
                  values={{
                    done: mode.steps.filter((step) => step.done).length,
                    total: mode.steps.length,
                  }}
                />
              </TypographyP>
            </Row>
            <OverviewSetupRows
              organizationSlug={organizationSlug}
              steps={mode.steps}
              firstProjectId={mode.firstProjectId}
              renderLink={renderLink}
            />
          </Rows>
          <section className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
            <OverviewConnectAgentCard compact className="min-w-0 flex-1" />
            {slackConnectCard}
          </section>
          <OverviewDeveloperResources />
        </>
      ) : null}

      {mode.kind === "attention" || (mode.kind === "default" && mode.attentionFailed) ? (
        <Rows
          tagName="section"
          spacing="1.5u"
          aria-label={intl.formatMessage(stateMessages.attentionLabel)}
        >
          <OverviewSectionHeader
            label={intl.formatMessage(stateMessages.attentionLabel)}
            href={`${orgHref}/jobs`}
            hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewJobs)}
            renderLink={renderLink}
          />
          {mode.kind === "attention" ? (
            <OverviewAttentionRows
              risks={mode.risks.items}
              canManageJobs={canManageJobs}
              now={now}
              renderLink={renderLink}
            />
          ) : (
            <LoadError
              size="compact"
              title={intl.formatMessage(stateMessages.attentionError)}
              onRetry={adaptive.retryAttention}
            />
          )}
        </Rows>
      ) : null}

      {isPersonal ? (
        <Rows
          tagName="section"
          spacing="1.5u"
          aria-label={intl.formatMessage(stateMessages.assignedLabel)}
        >
          <OverviewSectionHeader
            label={intl.formatMessage(stateMessages.assignedLabel)}
            href={`${orgHref}/my-jobs`}
            hrefLabel={intl.formatMessage(stateMessages.viewMyJobs)}
            renderLink={renderLink}
          />
          {mode.assignments.length > 0 ? (
            <OverviewAssignmentRows
              organizationSlug={organizationSlug}
              assignments={mode.assignments.slice(0, OVERVIEW_ASSIGNMENT_LIMIT)}
              workloadByJobId={adaptive.workloadByJobId}
              now={now}
              renderLink={renderLink}
            />
          ) : null}
          {mode.isPartial || mode.isOutdated ? (
            <LoadError
              size="compact"
              title={intl.formatMessage(
                !mode.isPartial
                  ? stateMessages.assignmentsOutdated
                  : mode.assignments.length > 0
                    ? stateMessages.assignmentsPartial
                    : stateMessages.assignmentsError,
              )}
              onRetry={adaptive.retryAssignments}
            />
          ) : null}
          {mode.isCapped ? (
            <Text size="small" tone="subtle">
              {intl.formatMessage(stateMessages.assignmentsCapped)}
            </Text>
          ) : null}
        </Rows>
      ) : null}

      {isSetup ? null : (
        <>
          {qaAttentionCard}
          <section className="flex flex-col gap-4 lg:flex-row lg:items-start">
            {isPersonal ? waitingSection : activitySection}
            {projectsSection}
          </section>
          {!isPersonal && (queriesSection || automationsSection) ? (
            <section className="flex flex-col gap-4 lg:flex-row lg:items-start">
              {queriesSection}
              {automationsSection}
            </section>
          ) : null}
        </>
      )}
    </PageShell>
  );
}

function OverviewListRow({
  title,
  description,
  secondary,
  avatar,
  badge,
  timestamp,
  footer,
  href,
  onClick,
  renderLink,
}: {
  title: string;
  description: string;
  secondary?: string;
  avatar?: ReactNode;
  badge: ReactNode;
  timestamp?: string | null;
  footer?: ReactNode;
  href: string | null;
  onClick?: () => void;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const date = timestamp ? new Date(timestamp) : null;
  const item = (
    <Item className="flex-nowrap gap-2 rounded-none border-0 px-3 py-3">
      {avatar ? <ItemMedia>{avatar}</ItemMedia> : null}
      <ItemContent className="min-w-0">
        <Tooltip whenTruncated>
          <TooltipTrigger render={<ItemTitle className="line-clamp-2 w-full wrap-anywhere" />}>
            {title}
          </TooltipTrigger>
          <TooltipContent>{title}</TooltipContent>
        </Tooltip>
        {description ? (
          <ItemDescription className="wrap-anywhere text-xs">{description}</ItemDescription>
        ) : null}
        {secondary ? (
          <ItemDescription className="wrap-anywhere text-xs">{secondary}</ItemDescription>
        ) : null}
      </ItemContent>
      <Rows spacing="0.5u" alignX="end">
        {badge}
        {date && !Number.isNaN(date.getTime()) ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <time
                  dateTime={timestamp ?? undefined}
                  className="max-w-28 text-end text-xs leading-tight text-muted-foreground"
                />
              }
            >
              {intl.formatDate(date, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </TooltipTrigger>
            <TooltipContent>
              {intl.formatDate(date, { dateStyle: "medium", timeStyle: "short" })}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </Rows>
      {href ? (
        <ItemActions>
          <CaretRightIcon className="size-4 text-subtle-foreground rtl:rotate-180" aria-hidden />
        </ItemActions>
      ) : null}
    </Item>
  );
  const row = footer ? (
    <>
      {item}
      <div className="px-3 pb-3 empty:hidden">{footer}</div>
    </>
  ) : (
    item
  );

  return (
    <li className="first:rounded-t-xl last:rounded-b-xl">
      {href
        ? renderLink({
            href,
            onClick,
            className:
              "block rounded-[inherit] hover:bg-accent-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            children: row,
          })
        : row}
    </li>
  );
}

function OverviewActivityRow({
  item,
  renderLink,
}: {
  item: OverviewActivityItem;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  return (
    <OverviewListRow
      title={formatOverviewTitle(item.title, intl)}
      description={formatOverviewActivitySubtitle(item, intl)}
      badge={<StatusPill status={item.status} />}
      timestamp={item.updatedAt}
      href={item.href}
      renderLink={renderLink}
    />
  );
}

function OverviewProjectRow({
  organizationSlug,
  project,
  progress,
  assignedCount,
  showAwaitingLanguages,
  now,
  renderLink,
}: {
  organizationSlug: string;
  project: OverviewProjectItem;
  progress: OverviewProgressState;
  assignedCount: number;
  showAwaitingLanguages: boolean;
  now: number;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const failedCount = Math.max(project.failedCount, project.deliveryFailed ? 1 : 0);
  const isReviewed =
    progress.status === "ready" && progress.progress.isComplete && project.openCount === 0;
  const badge: { intent: SemanticIntent; label: string } =
    failedCount > 0
      ? {
          intent: "destructive",
          label: intl.formatMessage(dashboardPageViewMessages.projectFailedCount, {
            count: failedCount,
          }),
        }
      : assignedCount > 0
        ? {
            intent: "info",
            label: intl.formatMessage(stateMessages.projectAssigned, { count: assignedCount }),
          }
        : isReviewed
          ? { intent: "success", label: intl.formatMessage(stateMessages.projectReviewed) }
          : {
              intent: "info",
              label: intl.formatMessage(dashboardPageViewMessages.projectOpenCount, {
                count: project.openCount,
              }),
            };
  const latestJob = project.latestJobTitle
    ? [formatOverviewTitle(project.latestJobTitle, intl), project.localeRoute]
        .filter(Boolean)
        .join(" · ")
    : undefined;
  return (
    <OverviewListRow
      title={project.name}
      description={
        project.description?.trim() || intl.formatMessage(projectsTableMessages.noDescriptionYet)
      }
      secondary={latestJob}
      avatar={
        <ProjectAvatar
          project={{
            id: project.id,
            name: project.name,
            icon: project.icon,
            logoUrl: project.logoUrl ?? null,
            externalProviderKind: project.providerKind,
            source: project.source,
          }}
        />
      }
      badge={
        <Badge intent={badge.intent} appearance="muted" className="border-transparent">
          {badge.label}
        </Badge>
      }
      footer={
        <OverviewProjectProgress
          state={progress}
          nextDueAt={project.nextDueAt ?? null}
          deliveryFailed={project.deliveryFailed ?? false}
          showAwaitingLanguages={showAwaitingLanguages}
          now={now}
        />
      }
      timestamp={project.latestJobTitle ? project.latestJobAt : null}
      href={project.href}
      onClick={() => recordRecentProjectVisit(organizationSlug, project.id)}
      renderLink={renderLink}
    />
  );
}

function OverviewBoardRow({
  issue,
  askedName,
  renderLink,
}: {
  issue: OverviewBoardItem;
  askedName?: string | null;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const asked = askedName ? intl.formatMessage(stateMessages.askedName, { name: askedName }) : null;
  return renderLink({
    href: issue.href,
    className:
      "flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 hover:bg-accent-muted",
    children: (
      <>
        <IssuePriorityIcon
          priority={issue.priority}
          size="sm"
          className={issue.priority === "P1" ? "bg-warning-solid text-2xs" : "text-2xs"}
        />
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <span className="w-24 shrink-0 truncate font-mono text-xs leading-4 text-muted-foreground tabular-nums" />
            }
          >
            {issue.identifier}
          </TooltipTrigger>
          <TooltipContent>{issue.identifier}</TooltipContent>
        </Tooltip>
        <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.25u">
          <Text lineClamp={1} size="small" weight="medium" tone="content">
            {issue.title}
          </Text>
          <Text lineClamp={1} size="xsmall" tone="subtle">
            {[issue.projectName, issue.locale, asked].filter(Boolean).join(" · ")}
          </Text>
        </Box>
        <span className="flex w-8 shrink-0 justify-end text-end text-xs leading-4 text-muted-foreground">
          <RelativeTime value={issue.updatedAt} format="compact" />
        </span>
      </>
    ),
  });
}

function OverviewAutomationRow({
  run,
  renderLink,
}: {
  run: OverviewAutomationItem;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();

  return (
    <OverviewListRow
      title={run.name}
      description={formatTriggerSource(run.triggerSource, intl)}
      badge={<StatusPill status={run.status} />}
      timestamp={run.updatedAt}
      href={run.href}
      renderLink={renderLink}
    />
  );
}
