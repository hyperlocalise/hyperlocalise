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
import { CaretRightIcon, ChatCircleIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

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
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import {
  dailySeriesDays,
  type OverviewActivityItem,
  type OverviewAutomationItem,
  type OverviewBoardItem,
  type OverviewJobKind,
  type OverviewProjectItem,
  type OverviewResolvedTitle,
  type WorkspaceOverviewSnapshot,
} from "@/lib/workspace/overview-snapshot-model";

import { OverviewConnectAgentCard } from "../../_components/overview/overview-connect-agent-card";
import { OverviewDeveloperResources } from "../../_components/overview/overview-developer-resources";
import { IssuePriorityIcon } from "../../_components/issue-detail/issue-priority-icon";
import { formatCompactRelativeTimestamp } from "../../_components/workspace-files-shared";
import { PageHeader, WorkspacePageShell } from "../../_components/workspace-resource-shared";
import { jobsPageViewMessages } from "../../jobs/_components/jobs-page-view.messages";
import { PROJECT_OVERVIEW_CALM_MESH_SRC } from "../../projects/[projectId]/_components/project-overview-mesh-stage";
import { ProjectAvatar } from "../../projects/_components/project-avatar";
import { projectsTableMessages } from "../../projects/_components/projects-table.messages";
import { recordRecentProjectVisit } from "../../projects/_components/recent-projects";
import { dashboardPageViewMessages } from "./dashboard-page-view.messages";

const JOB_KIND_MESSAGES = {
  translation: jobsPageViewMessages.kindTranslation,
  research: jobsPageViewMessages.kindResearch,
  review: jobsPageViewMessages.kindReview,
  proofread: jobsPageViewMessages.kindProofread,
  sync: jobsPageViewMessages.kindSync,
  asset_management: jobsPageViewMessages.kindAssetManagement,
} as const;

const SPARKLINE_MIN_HEIGHT_PX = 10;
const OVERVIEW_LIST_CLASSES = "gap-0 divide-y divide-border rounded-xl border border-border";
const SPARKLINE_MAX_HEIGHT_PX = 40;
const SPARKLINE_BAR_CLASSES = [
  "bg-blue-300",
  "bg-blue-500",
  "bg-blue-500",
  "bg-primary-solid",
  "bg-blue-600",
  "bg-blue-300",
  "bg-blue-600",
] as const;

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

export type DashboardLinkRenderer = (props: {
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) => ReactNode;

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
}: Parameters<DashboardLinkRenderer>[0]) {
  return (
    <Link href={href} className={className} onClick={onClick}>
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

function formatOverviewTitle(title: OverviewResolvedTitle, intl: IntlShape) {
  switch (title.kind) {
    case "text":
      return title.text;
    case "review":
      return intl.formatMessage(jobsPageViewMessages.reviewJobName, { criteria: title.criteria });
    case "sync":
      return intl.formatMessage(jobsPageViewMessages.syncJobName, {
        direction:
          title.direction ?? intl.formatMessage(jobsPageViewMessages.syncDirectionFallback),
        connector: title.connectorKind,
      });
    case "id":
      return title.id;
  }
}

function formatOverviewJobKind(
  jobKind: OverviewJobKind | null,
  jobType: string | null,
  intl: IntlShape,
) {
  if (!jobKind) {
    return null;
  }

  if (jobKind === "translation" && jobType) {
    return intl.formatMessage(jobsPageViewMessages.kindTranslationWithType, { type: jobType });
  }

  return intl.formatMessage(JOB_KIND_MESSAGES[jobKind]);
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

function Sparkline({ label, series }: { label: string; series: readonly number[] }) {
  const intl = useIntl();
  const peak = Math.max(...series, 1);
  const days = dailySeriesDays(undefined, series.length);
  const chartLabel = intl.formatMessage(dashboardPageViewMessages.sparklineChartAriaLabel, {
    metric: label,
    values: series.map((value) => intl.formatNumber(value)).join(", "),
  });

  return (
    <div
      className="flex h-10 w-full shrink-0 items-end gap-[5px]"
      role="group"
      aria-label={chartLabel}
    >
      {series.map((value, index) => {
        const day = days[index];
        const tooltip = intl.formatMessage(dashboardPageViewMessages.sparklineBarTooltip, {
          date: day
            ? intl.formatDate(day, { day: "numeric", month: "short", timeZone: "UTC" })
            : "",
          count: intl.formatNumber(value),
        });

        return (
          <Tooltip key={day?.toISOString() ?? index}>
            <TooltipTrigger
              delay={0}
              render={
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={tooltip}
                  className={cn(
                    "min-w-0 grow rounded-[2px] border-0 p-0",
                    SPARKLINE_BAR_CLASSES[index % SPARKLINE_BAR_CLASSES.length],
                  )}
                  style={{
                    height: `${SPARKLINE_MIN_HEIGHT_PX + (value / peak) * (SPARKLINE_MAX_HEIGHT_PX - SPARKLINE_MIN_HEIGHT_PX)}px`,
                  }}
                />
              }
            />
            <TooltipContent>
              <span className="tabular-nums">{tooltip}</span>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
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

function OverviewSectionHeader({
  label,
  href,
  hrefLabel,
  renderLink,
}: {
  label: string;
  href: string;
  hrefLabel: string;
  renderLink: DashboardLinkRenderer;
}) {
  return (
    <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
      <TypographyP size="small" weight="bold" tone="subtle" capitalization="uppercase">
        {label}
      </TypographyP>
      {renderLink({
        href,
        className: "text-[13px] leading-5 font-medium text-foreground hover:underline",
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
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-14 w-full rounded-xl" />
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

function OverviewMetricCard({
  label,
  value,
  detail,
  series,
  isLoading,
}: {
  label: string;
  value: number;
  detail: string;
  series?: readonly number[];
  isLoading: boolean;
}) {
  const intl = useIntl();
  // Fade in only when values replace the skeleton, not when cached data renders straight away.
  const [revealOnLoad] = useState(isLoading);

  return (
    <Card
      size="sm"
      className={cn(
        "relative min-h-[148px] min-w-0",
        revealOnLoad && "transition-[background-color,box-shadow] duration-enter ease-out-quint",
        isLoading && "bg-transparent ring-0",
      )}
    >
      {isLoading ? <Skeleton className="absolute inset-0" aria-hidden /> : null}
      <CardContent
        className={cn(
          revealOnLoad && "transition-opacity duration-enter ease-out-quint",
          isLoading && "invisible opacity-0",
        )}
        aria-hidden={isLoading}
      >
        <Rows spacing="2u">
          <TypographyP size="small" weight="medium" tone="subtle">
            {label}
          </TypographyP>
          <Rows spacing="0.5u">
            <TypographyP weight="medium" className="text-3xl/loose tabular-nums">
              {intl.formatNumber(value)}
            </TypographyP>
            <TypographyP size="small" tone="subtle">
              {detail}
            </TypographyP>
          </Rows>
          {series &&
            (isLoading ? <div className="h-10" /> : <Sparkline label={label} series={series} />)}
        </Rows>
      </CardContent>
    </Card>
  );
}

function OverviewMetricsTray({
  overview,
  automationsVisible,
  isLoading,
  isError,
  loadingLabel,
  errorMessage,
}: {
  overview: WorkspaceOverviewSnapshot;
  automationsVisible: boolean;
  isLoading: boolean;
  isError: boolean;
  loadingLabel: string;
  errorMessage: string;
}) {
  const intl = useIntl();
  const { jobs, translations, automations, issues } = overview.metrics;

  return (
    <section
      className="relative overflow-clip rounded-3xl border border-border p-3"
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
      <div className="relative">
        {!isLoading && isError ? (
          <Card size="sm">
            <CardContent>
              <TypographyP size="small" tone="subtle">
                {errorMessage}
              </TypographyP>
            </CardContent>
          </Card>
        ) : (
          <Grid
            columns={{ base: 1, small: 2, extraLarge: automationsVisible ? 4 : 3 }}
            spacing="1.5u"
          >
            <OverviewMetricCard
              label={intl.formatMessage(dashboardPageViewMessages.jobsMetric)}
              value={jobs.count}
              detail={intl.formatMessage(dashboardPageViewMessages.lastSevenDays)}
              series={jobs.series}
              isLoading={isLoading}
            />
            <OverviewMetricCard
              label={intl.formatMessage(dashboardPageViewMessages.translationsMetric)}
              value={translations.count}
              detail={intl.formatMessage(dashboardPageViewMessages.lastSevenDays)}
              series={translations.series}
              isLoading={isLoading}
            />
            {automationsVisible ? (
              <OverviewMetricCard
                label={intl.formatMessage(dashboardPageViewMessages.automationsMetric)}
                value={automations?.total ?? 0}
                detail={intl.formatMessage(dashboardPageViewMessages.pausedCount, {
                  count: automations?.paused ?? 0,
                })}
                isLoading={isLoading}
              />
            ) : null}
            <OverviewMetricCard
              label={intl.formatMessage(dashboardPageViewMessages.issuesMetric)}
              value={issues.open}
              detail={intl.formatMessage(dashboardPageViewMessages.p1Count, {
                count: issues.p1,
              })}
              isLoading={isLoading}
            />
          </Grid>
        )}
      </div>
    </section>
  );
}

export function DashboardPageView({
  organizationSlug,
  overview,
  automationsEnabled = false,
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
  automationsEnabled?: boolean;
  isLoading?: boolean;
  isError?: boolean;
  sectionStatus?: OverviewSectionStatuses;
  onNewRequest: () => void;
  qaAttentionCard?: ReactNode;
  slackConnectCard?: ReactNode;
  renderLink?: DashboardLinkRenderer;
}) {
  const intl = useIntl();
  const jobsHref = `/org/${organizationSlug}/jobs`;
  const projectsHref = `/org/${organizationSlug}/projects`;
  const issuesHref = `/org/${organizationSlug}/issues`;
  const automationsHref = `/org/${organizationSlug}/automations`;
  const metricsStatus = resolveSectionStatus(sectionStatus?.metrics, isLoading, isError);
  const activityStatus = resolveSectionStatus(sectionStatus?.activity, isLoading, isError);
  const projectsStatus = resolveSectionStatus(sectionStatus?.projects, isLoading, isError);
  const boardStatus = resolveSectionStatus(sectionStatus?.board, isLoading, isError);
  const automationsStatus = resolveSectionStatus(sectionStatus?.automations, isLoading, isError);
  const automationsVisible = automationsEnabled;
  const automationsMetricVisible =
    automationsEnabled && (metricsStatus.isLoading || overview.metrics.automations !== null);
  const loadingLabel = intl.formatMessage(dashboardPageViewMessages.loadingWorkspaceOverview);
  const errorMessage = intl.formatMessage(dashboardPageViewMessages.overviewLoadError);

  return (
    <WorkspacePageShell data-testid="page-dashboard">
      <PageHeader
        title={intl.formatMessage(dashboardPageViewMessages.pageTitle)}
        actions={
          <Button type="button" className="w-full sm:w-fit" onClick={onNewRequest}>
            <ChatCircleIcon />
            <FormattedMessage {...dashboardPageViewMessages.newRequest} />
          </Button>
        }
      />

      <OverviewMetricsTray
        overview={overview}
        automationsVisible={automationsMetricVisible}
        isLoading={metricsStatus.isLoading}
        isError={metricsStatus.isError}
        loadingLabel={loadingLabel}
        errorMessage={errorMessage}
      />

      {qaAttentionCard}

      <section className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="flex w-full min-w-0 flex-col gap-3 lg:w-[420px] lg:shrink-0">
          <OverviewSectionHeader
            label={intl.formatMessage(dashboardPageViewMessages.activityLabel)}
            href={jobsHref}
            hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewJobs)}
            renderLink={renderLink}
          />
          <OverviewFeed
            isLoading={activityStatus.isLoading}
            isError={activityStatus.isError}
            isEmpty={overview.activity.length === 0}
            emptyMessage={intl.formatMessage(dashboardPageViewMessages.activityEmpty)}
            errorMessage={errorMessage}
            loadingLabel={loadingLabel}
          >
            <ItemGroup className={OVERVIEW_LIST_CLASSES}>
              {overview.activity.map((item) => (
                <OverviewActivityRow key={item.id} item={item} renderLink={renderLink} />
              ))}
            </ItemGroup>
          </OverviewFeed>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <OverviewSectionHeader
            label={intl.formatMessage(dashboardPageViewMessages.projectsLabel)}
            href={projectsHref}
            hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewAll)}
            renderLink={renderLink}
          />
          <OverviewFeed
            isLoading={projectsStatus.isLoading}
            isError={projectsStatus.isError}
            isEmpty={overview.projects.length === 0}
            emptyMessage={intl.formatMessage(dashboardPageViewMessages.projectsEmpty)}
            errorMessage={errorMessage}
            loadingLabel={loadingLabel}
          >
            <ItemGroup className={OVERVIEW_LIST_CLASSES}>
              {overview.projects.map((project) => (
                <OverviewProjectRow
                  key={project.id}
                  organizationSlug={organizationSlug}
                  project={project}
                  renderLink={renderLink}
                />
              ))}
            </ItemGroup>
          </OverviewFeed>
        </div>
      </section>

      <section
        className={cn(
          "flex flex-col gap-4",
          automationsVisible ? "lg:flex-row lg:items-start" : "",
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <OverviewSectionHeader
            label={intl.formatMessage(dashboardPageViewMessages.boardLabel)}
            href={issuesHref}
            hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewBoard)}
            renderLink={renderLink}
          />
          <OverviewFeed
            isLoading={boardStatus.isLoading}
            isError={boardStatus.isError}
            isEmpty={overview.board.length === 0}
            emptyMessage={intl.formatMessage(dashboardPageViewMessages.boardEmpty)}
            errorMessage={errorMessage}
            loadingLabel={loadingLabel}
          >
            {overview.board.map((issue) => (
              <OverviewBoardRow key={issue.id} issue={issue} renderLink={renderLink} />
            ))}
          </OverviewFeed>
        </div>

        {automationsVisible ? (
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <OverviewSectionHeader
              label={intl.formatMessage(dashboardPageViewMessages.automationsLabel)}
              href={automationsHref}
              hrefLabel={intl.formatMessage(dashboardPageViewMessages.viewAutomations)}
              renderLink={renderLink}
            />
            <OverviewFeed
              isLoading={automationsStatus.isLoading}
              isError={automationsStatus.isError}
              isEmpty={overview.automations.length === 0}
              emptyMessage={intl.formatMessage(dashboardPageViewMessages.automationsEmpty)}
              errorMessage={errorMessage}
              loadingLabel={loadingLabel}
            >
              <ItemGroup className={OVERVIEW_LIST_CLASSES}>
                {overview.automations.map((run) => (
                  <OverviewAutomationRow key={run.id} run={run} renderLink={renderLink} />
                ))}
              </ItemGroup>
            </OverviewFeed>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
        <OverviewConnectAgentCard compact className="min-w-0 flex-1" />
        {slackConnectCard}
      </section>

      <OverviewDeveloperResources />
    </WorkspacePageShell>
  );
}

function OverviewListRow({
  title,
  description,
  secondary,
  avatar,
  badge,
  timestamp,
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
  href: string | null;
  onClick?: () => void;
  renderLink: DashboardLinkRenderer;
}) {
  const intl = useIntl();
  const date = timestamp ? new Date(timestamp) : null;
  const row = (
    <Item className="flex-nowrap gap-2 rounded-none border-0 px-3 py-3">
      {avatar ? <ItemMedia>{avatar}</ItemMedia> : null}
      <ItemContent className="min-w-0">
        <ItemTitle className="line-clamp-2 w-full wrap-anywhere" title={title}>
          {title}
        </ItemTitle>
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
          <time
            dateTime={timestamp ?? undefined}
            title={intl.formatDate(date, { dateStyle: "medium", timeStyle: "short" })}
            className="max-w-28 text-end text-xs leading-tight text-muted-foreground"
          >
            {intl.formatDate(date, {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </time>
        ) : null}
      </Rows>
      {href ? (
        <ItemActions>
          <CaretRightIcon className="size-4 text-subtle-foreground rtl:rotate-180" aria-hidden />
        </ItemActions>
      ) : null}
    </Item>
  );

  return (
    <li className="first:rounded-t-xl last:rounded-b-xl">
      {href
        ? renderLink({
            href,
            onClick,
            className:
              "block rounded-[inherit] hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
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
  renderLink: DashboardLinkRenderer;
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
  renderLink,
}: {
  organizationSlug: string;
  project: OverviewProjectItem;
  renderLink: DashboardLinkRenderer;
}) {
  const intl = useIntl();
  const hasFailures = project.failedCount > 0;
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
        <Badge
          intent={hasFailures ? "destructive" : "info"}
          appearance="muted"
          className="border-transparent"
        >
          {hasFailures
            ? intl.formatMessage(dashboardPageViewMessages.projectFailedCount, {
                count: project.failedCount,
              })
            : intl.formatMessage(dashboardPageViewMessages.projectOpenCount, {
                count: project.openCount,
              })}
        </Badge>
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
  renderLink,
}: {
  issue: OverviewBoardItem;
  renderLink: DashboardLinkRenderer;
}) {
  return renderLink({
    href: issue.href,
    className:
      "flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 hover:bg-muted/40",
    children: (
      <>
        <IssuePriorityIcon
          priority={issue.priority}
          size="sm"
          className={issue.priority === "P1" ? "bg-warning-solid text-[11px]" : "text-[11px]"}
        />
        <span
          className="w-24 shrink-0 truncate font-mono text-xs leading-4 text-muted-foreground tabular-nums"
          title={issue.identifier}
        >
          {issue.identifier}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate text-[13px] leading-5 font-medium text-foreground">
            {issue.title}
          </p>
          <p className="truncate text-xs leading-4 text-muted-foreground">
            {[issue.projectName, issue.locale].filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className="flex w-8 shrink-0 justify-end text-right text-xs leading-4 text-muted-foreground">
          {formatCompactRelativeTimestamp(issue.updatedAt)}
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
  renderLink: DashboardLinkRenderer;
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
