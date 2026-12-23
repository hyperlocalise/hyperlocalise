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
import { useState, type ComponentType } from "react";
import {
  ArrowsInLineHorizontalIcon,
  CheckCircleIcon,
  CircleDashedIcon,
  CircleHalfIcon,
  ClockIcon,
  EyeIcon,
  ProhibitIcon,
  QuestionIcon,
  RobotIcon,
  WarningIcon,
  XCircleIcon,
  type IconProps,
  type IconWeight,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Skeleton } from "@/components/ui/skeleton";
import { RelativeTime } from "@/components/ui/relative-time";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import {
  formatJobFailureReason,
  readJobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";
import { TmsProviderBrandMark } from "@/lib/providers/shared/tms-provider-brand-mark";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import {
  formatJobKind,
  formatJobTime,
  getJobName,
  getJobTargetLocaleIds,
  type JobRow,
  type JobsLinkRenderer,
} from "./job-row";
import {
  boardStatusColumns,
  buildJobContentEditorHref,
  buildJobDetailHref,
  getDueUrgency,
  isKanbanStatus,
  isTerminalBoardStatus,
  jobDueDate,
  sortBoardJobs,
  type KanbanStatus,
} from "./jobs-view-helpers";
import { jobsKanbanBoardMessages } from "./jobs-kanban-board.messages";
import { getJobStatusMessage, jobsPageViewMessages } from "./jobs-page-view.messages";
import { formatLocaleList } from "./provider-crowdin-job-display";

export type ColumnKey = KanbanStatus | "other";

type ColumnStyle = {
  icon: ComponentType<IconProps>;
  iconWeight: IconWeight;
  iconClassName: string;
  accentClassName: string;
  surfaceClassName: string;
  countClassName: string;
};

/*
 * Only the columns that need a person (review, failed) get a tinted surface, so attention
 * lands there first. Every status also carries a distinct icon so color is never the only cue.
 */
export const columnStyles: Record<ColumnKey, ColumnStyle> = {
  queued: {
    icon: CircleDashedIcon,
    iconWeight: "bold",
    iconClassName: "text-neutral",
    accentClassName: "border-t-neutral",
    surfaceClassName: "bg-muted-faint",
    countClassName: "bg-neutral-muted text-neutral",
  },
  running: {
    icon: CircleHalfIcon,
    iconWeight: "fill",
    iconClassName: "text-info",
    accentClassName: "border-t-info",
    surfaceClassName: "bg-muted-faint",
    countClassName: "bg-info-muted text-info",
  },
  waiting_for_review: {
    icon: EyeIcon,
    iconWeight: "bold",
    iconClassName: "text-warning",
    accentClassName: "border-t-warning",
    surfaceClassName: "bg-warning-muted",
    countClassName: "bg-warning-muted text-warning",
  },
  failed: {
    icon: XCircleIcon,
    iconWeight: "fill",
    iconClassName: "text-destructive",
    accentClassName: "border-t-destructive",
    surfaceClassName: "bg-destructive-muted",
    countClassName: "bg-destructive-muted text-destructive",
  },
  succeeded: {
    icon: CheckCircleIcon,
    iconWeight: "fill",
    iconClassName: "text-success",
    accentClassName: "border-t-success",
    surfaceClassName: "bg-muted-faint",
    countClassName: "bg-success-muted text-success",
  },
  cancelled: {
    icon: ProhibitIcon,
    iconWeight: "bold",
    iconClassName: "text-subtle-foreground",
    accentClassName: "border-t-neutral-border",
    surfaceClassName: "bg-muted-faint",
    countClassName: "bg-neutral-muted text-neutral",
  },
  other: {
    icon: QuestionIcon,
    iconWeight: "bold",
    iconClassName: "text-subtle-foreground",
    accentClassName: "border-t-neutral-border",
    surfaceClassName: "bg-muted-faint",
    countClassName: "bg-neutral-muted text-neutral",
  },
};

const BOARD_HEIGHT_CLASS_NAME = "h-[calc(100dvh-16rem)] min-h-[28rem]";
const COLUMN_WIDTH_CLASS_NAME = "w-76";
const DEFAULT_COLLAPSED_COLUMNS: readonly ColumnKey[] = ["cancelled"];
const CLOSED_COLUMN_VISIBLE_LIMIT = 20;
const MAX_VISIBLE_LOCALES = 2;
const MAX_VISIBLE_ASSIGNEES = 2;

type BoardColumnData = {
  key: ColumnKey;
  jobs: JobRow[];
};

type CardSharedProps = {
  buildJobDetailHref: typeof buildJobDetailHref;
  now?: number;
  organizationSlug: string;
  projectId?: string;
  renderJobLink: JobsLinkRenderer;
};

/**
 * The editor link for a job, if any. A vendor team's manager also lists the team's tasks given to
 * others, whose editor only their owner opens.
 */
export function useJobContentEditorHref(
  organizationSlug: string,
  projectId: string | null | undefined,
  job: JobRow,
) {
  const session = useOptionalAppShellSession();
  if (session?.isVendor && job.ownerUserId !== session.vendorUserId) {
    return null;
  }
  return buildJobContentEditorHref(organizationSlug, projectId, job);
}

export function JobRowActions({
  buildJobDetailHref: buildDetailHref = buildJobDetailHref,
  job,
  organizationSlug,
  projectId,
  renderJobLink,
}: {
  buildJobDetailHref?: typeof buildJobDetailHref;
  job: JobRow;
  organizationSlug: string;
  projectId?: string;
  renderJobLink: JobsLinkRenderer;
}) {
  const intl = useIntl();
  const resolvedProjectId = projectId ?? job.projectId;
  const detailHref = buildDetailHref(organizationSlug, resolvedProjectId, job.id);
  const contentEditorHref = useJobContentEditorHref(organizationSlug, resolvedProjectId, job);
  const detailsLabel = intl.formatMessage(jobsKanbanBoardMessages.details);
  const openEditorLabel = intl.formatMessage(jobsKanbanBoardMessages.openEditor);

  return (
    <Row
      spacing="1u"
      alignX="end"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
    >
      {detailHref ? (
        renderJobLink({ href: detailHref, kind: "details", children: detailsLabel })
      ) : (
        <Button variant="outline" size="sm" width="content" disabled>
          {detailsLabel}
        </Button>
      )}
      {contentEditorHref
        ? renderJobLink({
            href: contentEditorHref,
            kind: "content-editor",
            children: openEditorLabel,
          })
        : null}
    </Row>
  );
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function LocaleChips({ localeIds }: { localeIds: string[] }) {
  const intl = useIntl();
  const visible = localeIds.slice(0, MAX_VISIBLE_LOCALES);
  const hiddenCount = localeIds.length - visible.length;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Box
            tagName="span"
            display="flex"
            minWidth="0"
            alignY="center"
            spacing="0.5u"
            overflow="hidden"
          />
        }
      >
        {visible.map((localeId) => (
          <span
            key={localeId}
            className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 font-mono text-2xs leading-none text-muted-foreground"
          >
            {localeId}
          </span>
        ))}
        {hiddenCount > 0 ? (
          <Text tagName="span" flexSize="fixed" size="xxsmall" lineHeight="none" tone="subtle">
            {intl.formatMessage(jobsKanbanBoardMessages.moreLocales, { count: hiddenCount })}
          </Text>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{formatLocaleList(localeIds)}</TooltipContent>
    </Tooltip>
  );
}

export function DueChip({ job, now }: { job: JobRow; now?: number }) {
  const intl = useIntl();
  const dueDate = jobDueDate(job);
  const urgency = getDueUrgency(dueDate, now ?? Date.now());
  if (!dueDate || !urgency) return null;

  const due = formatJobTime(dueDate, intl, now);
  const isClosed = isTerminalBoardStatus(job.status);
  const isOverdue = urgency === "overdue" && !isClosed;
  const isSoon = urgency === "soon" && !isClosed;
  const Icon = isOverdue ? WarningIcon : ClockIcon;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            data-slot="due-chip"
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-2xs leading-none font-medium",
              isOverdue
                ? "bg-destructive-muted text-destructive"
                : isSoon
                  ? "bg-warning-muted text-warning"
                  : "text-muted-foreground",
            )}
          />
        }
      >
        <Icon className="size-3" weight={isOverdue ? "fill" : "regular"} />
        <RelativeTime value={dueDate} distant="relative" now={now} showTooltip={false} />
      </TooltipTrigger>
      <TooltipContent>
        {intl.formatMessage(
          isOverdue ? jobsKanbanBoardMessages.overdueMeta : jobsKanbanBoardMessages.dueMeta,
          { due },
        )}
      </TooltipContent>
    </Tooltip>
  );
}

export function JobAssignees({ job }: { job: JobRow }) {
  const intl = useIntl();
  const users = job.externalAssignedUsers ?? [];

  if (users.length === 0) {
    if (job.assigneeType !== "agent") return null;
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Avatar
              data-slot="avatar"
              size="xs"
              role="img"
              aria-label={intl.formatMessage(jobsPageViewMessages.assigneeAgent)}
            />
          }
        >
          <AvatarFallback tone="category2">
            <RobotIcon className="size-3" weight="bold" />
          </AvatarFallback>
        </TooltipTrigger>
        <TooltipContent>{intl.formatMessage(jobsPageViewMessages.assigneeAgent)}</TooltipContent>
      </Tooltip>
    );
  }

  const visible = users.slice(0, MAX_VISIBLE_ASSIGNEES);
  const hiddenCount = users.length - visible.length;

  return (
    <Tooltip>
      <TooltipTrigger render={<AvatarGroup role="img" aria-label={users.join(", ")} />}>
        {visible.map((user) => (
          <Avatar key={user} size="xs">
            <AvatarFallback>{getInitials(user)}</AvatarFallback>
          </Avatar>
        ))}
        {hiddenCount > 0 ? (
          <AvatarGroupCount>
            {intl.formatMessage(jobsKanbanBoardMessages.moreAssignees, { count: hiddenCount })}
          </AvatarGroupCount>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{users.join(", ")}</TooltipContent>
    </Tooltip>
  );
}

function JobBoardCard({
  buildJobDetailHref: buildDetailHref,
  job,
  now,
  organizationSlug,
  projectId,
  renderJobLink,
}: CardSharedProps & { job: JobRow }) {
  const intl = useIntl();
  const resolvedProjectId = projectId ?? job.projectId;
  const detailHref = buildDetailHref(organizationSlug, resolvedProjectId, job.id);
  const contentEditorHref = useJobContentEditorHref(organizationSlug, resolvedProjectId, job);
  const name = getJobName(job, intl);
  const providerName = getTmsProviderBranding(job.externalProviderKind).name;
  const openEditorLabel = intl.formatMessage(jobsKanbanBoardMessages.openEditor);
  const failureDetails = readJobFailureDetails(job);
  const failureSummary = [
    failureDetails.reason ? formatJobFailureReason(failureDetails.reason) : null,
    failureDetails.failedLocales.length > 0
      ? intl.formatMessage(jobsPageViewMessages.unfinishedLocales, {
          locales: failureDetails.failedLocales.join(", "),
        })
      : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const localeIds = getJobTargetLocaleIds(job);
  const hasAssignees = (job.externalAssignedUsers?.length ?? 0) > 0 || job.assigneeType === "agent";
  const hasMeta = localeIds.length > 0 || Boolean(jobDueDate(job)) || hasAssignees || !projectId;

  return (
    <article
      className={cn(
        "group/card relative rounded-lg border bg-background p-3 shadow-resting transition-[border-color,box-shadow] duration-feedback hover:shadow-resting",
        job.status === "failed"
          ? "border-destructive-border hover:border-destructive-border"
          : "border-border hover:border-foreground/25",
      )}
    >
      {detailHref
        ? renderJobLink({
            href: detailHref,
            kind: "card",
            ariaLabel: intl.formatMessage(jobsKanbanBoardMessages.openJob, { name }),
            className:
              "absolute inset-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            children: null,
          })
        : null}

      <Row spacing="0.75u" alignY="center" width="auto">
        <Tooltip>
          <TooltipTrigger render={<Box tagName="span" flexSize="fixed" />}>
            <TmsProviderBrandMark
              providerKind={job.externalProviderKind}
              compact
              className="size-5 rounded-md p-0.5"
            />
          </TooltipTrigger>
          <TooltipContent>{providerName}</TooltipContent>
        </Tooltip>
        <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="xsmall" tone="subtle">
          <FormattedMessage
            {...jobsKanbanBoardMessages.kindWithTaskId}
            values={{
              kind: formatJobKind(job, intl),
              taskId: job.externalTaskId ?? job.id,
            }}
          />
        </Text>
        {contentEditorHref
          ? renderJobLink({
              href: contentEditorHref,
              kind: "content-editor",
              ariaLabel: openEditorLabel,
              className:
                "relative z-10 -my-1 size-7 shrink-0 px-0 opacity-0 transition-opacity group-hover/card:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
              children: <VisuallyHidden>{openEditorLabel}</VisuallyHidden>,
            })
          : null}
      </Row>

      <Tooltip whenTruncated>
        <TooltipTrigger
          render={
            <p className="mt-1.5 line-clamp-2 text-sm leading-snug font-medium text-foreground" />
          }
        >
          {name}
        </TooltipTrigger>
        <TooltipContent>{name}</TooltipContent>
      </Tooltip>

      {failureSummary ? (
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <Box
                tagName="p"
                display="flex"
                alignY="start"
                spacing="0.5u"
                textSize="xsmall"
                textTone="critical"
                paddingTop="0.75u"
              />
            }
          >
            <WarningIcon className="mt-px size-3.5 shrink-0" weight="fill" />
            <Text tagName="span" lineClamp={2} size="inherit">
              {failureSummary}
            </Text>
          </TooltipTrigger>
          <TooltipContent>{failureSummary}</TooltipContent>
        </Tooltip>
      ) : null}

      {hasMeta ? (
        <Box display="flex" alignY="center" spacing="0.75u" paddingTop="1.25u">
          {localeIds.length > 0 ? <LocaleChips localeIds={localeIds} /> : null}
          {!projectId ? (
            <Text tagName="span" minWidth="0" lineClamp={1} size="xxsmall" tone="subtle">
              {job.projectName ??
                job.projectId ??
                intl.formatMessage(jobsKanbanBoardMessages.workspaceFallback)}
            </Text>
          ) : null}
          <Box tagName="span" flexSize="grow" />
          <DueChip job={job} now={now} />
          <JobAssignees job={job} />
        </Box>
      ) : null}
    </article>
  );
}

function CollapsedColumnRail({
  columnKey,
  count,
  label,
  onExpand,
}: {
  columnKey: ColumnKey;
  count: number;
  label: string;
  onExpand: () => void;
}) {
  const intl = useIntl();
  const style = columnStyles[columnKey];
  const Icon = style.icon;

  return (
    <button
      type="button"
      onClick={onExpand}
      aria-label={intl.formatMessage(jobsKanbanBoardMessages.expandColumn, { status: label })}
      className={cn(
        "flex h-full w-11 shrink-0 flex-col items-center gap-3 rounded-xl border border-t-2 border-border py-3 transition-colors hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none",
        style.accentClassName,
        style.surfaceClassName,
      )}
    >
      <Icon className={cn("size-4", style.iconClassName)} weight={style.iconWeight} />
      <span
        className={cn(
          "rounded-full px-1.5 py-0.5 text-xs leading-none font-medium tabular-nums",
          style.countClassName,
        )}
      >
        {count}
      </span>
      <span className="text-sm font-medium text-foreground [writing-mode:vertical-rl]">
        {label}
      </span>
    </button>
  );
}

function BoardColumn({
  column,
  isLimitExpanded,
  label,
  onCollapse,
  onExpandLimit,
  ...cardProps
}: CardSharedProps & {
  column: BoardColumnData;
  isLimitExpanded: boolean;
  label: string;
  onCollapse: () => void;
  onExpandLimit: () => void;
}) {
  const intl = useIntl();
  const style = columnStyles[column.key];
  const Icon = style.icon;
  const isClosedColumn = column.key !== "other" && isTerminalBoardStatus(column.key);
  const isLimited =
    isClosedColumn && !isLimitExpanded && column.jobs.length > CLOSED_COLUMN_VISIBLE_LIMIT;
  const visibleJobs = isLimited ? column.jobs.slice(0, CLOSED_COLUMN_VISIBLE_LIMIT) : column.jobs;

  return (
    <section
      aria-label={intl.formatMessage(jobsKanbanBoardMessages.columnAriaLabel, {
        status: label,
        count: column.jobs.length,
      })}
      data-board-column={column.key}
      className={cn(
        "group/column flex h-full shrink-0 flex-col rounded-xl border border-t-2 border-border",
        COLUMN_WIDTH_CLASS_NAME,
        style.accentClassName,
        style.surfaceClassName,
      )}
    >
      <Box
        tagName="header"
        display="flex"
        alignY="center"
        spacing="1u"
        paddingX="1.5u"
        paddingTop="1.25u"
        paddingBottom="1u"
      >
        <Icon className={cn("size-4 shrink-0", style.iconClassName)} weight={style.iconWeight} />
        <Title tagName="h2" lineClamp={1} size="xxsmall" weight="medium" tone="content">
          {label}
        </Title>
        <span
          className={cn(
            "rounded-full px-1.5 py-0.5 text-xs leading-none font-medium tabular-nums",
            style.countClassName,
          )}
        >
          {column.jobs.length}
        </span>
        <Button
          type="button"
          variant="quiet"
          size="icon-xs"
          className="ms-auto opacity-0 transition-opacity group-hover/column:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          aria-label={intl.formatMessage(jobsKanbanBoardMessages.collapseColumn, { status: label })}
          onClick={onCollapse}
        >
          <ArrowsInLineHorizontalIcon />
        </Button>
      </Box>
      <Box
        display="flex"
        minHeight="0"
        flexSize="grow"
        flexDirection="column"
        spacing="1u"
        overflow="scrollY"
        paddingX="1u"
        paddingBottom="1u"
      >
        {column.jobs.length === 0 ? (
          <Empty size="compact" frame="dashed">
            <EmptyHeader>
              <EmptyDescription>
                <FormattedMessage {...jobsKanbanBoardMessages.noJobs} />
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          visibleJobs.map((job) => <JobBoardCard key={job.id} job={job} {...cardProps} />)
        )}
        {isLimited ? (
          <Button
            type="button"
            variant="quiet"
            size="sm"

            onClick={onExpandLimit}
          >
            <FormattedMessage
              {...jobsKanbanBoardMessages.showMore}
              values={{ count: column.jobs.length - CLOSED_COLUMN_VISIBLE_LIMIT }}
            />
          </Button>
        ) : null}
      </Box>
    </section>
  );
}

function BoardColumnSkeleton({ columnKey, label }: { columnKey: KanbanStatus; label: string }) {
  const style = columnStyles[columnKey];
  const Icon = style.icon;

  if (DEFAULT_COLLAPSED_COLUMNS.includes(columnKey)) {
    return (
      <div
        className={cn(
          "flex h-full w-11 shrink-0 flex-col items-center gap-3 rounded-xl border border-t-2 border-border py-3",
          style.accentClassName,
          style.surfaceClassName,
        )}
      >
        <Icon className={cn("size-4", style.iconClassName)} weight={style.iconWeight} />
        <Skeleton shape="round" height={4} width={5} />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-full shrink-0 flex-col rounded-xl border border-t-2 border-border",
        COLUMN_WIDTH_CLASS_NAME,
        style.accentClassName,
        style.surfaceClassName,
      )}
    >
      <Box
        display="flex"
        alignY="center"
        spacing="1u"
        paddingX="1.5u"
        paddingTop="1.25u"
        paddingBottom="1u"
      >
        <Icon className={cn("size-4 shrink-0", style.iconClassName)} weight={style.iconWeight} />
        <Text tagName="span" size="small" weight="medium" tone="content">
          {label}
        </Text>
        <Skeleton shape="round" height={4} width={5} />
      </Box>
      <Box display="flex" flexDirection="column" spacing="1u" paddingX="1u" paddingBottom="1u">
        {Array.from({ length: 2 }, (_, index) => (
          <Box
            key={index}
            borderRadius="medium"
            border="standard"
            background="canvas"
            padding="1.5u"
            display="flex"
            flexDirection="column"
            spacing="1.25u"
          >
            <Skeleton height={3} width="2/5" />
            <Skeleton height={4} width="4/5" />
            <Row spacing="0.5u">
              <Skeleton height={4} width={10} />
              <Skeleton height={4} width={10} />
              <Skeleton shape="round" size={5} align="end" />
            </Row>
          </Box>
        ))}
      </Box>
    </div>
  );
}

function JobsKanbanBoardSkeleton() {
  const intl = useIntl();

  return (
    <div
      role="status"
      className={cn("overflow-x-auto pb-2", BOARD_HEIGHT_CLASS_NAME)}
      aria-busy="true"
      aria-label={intl.formatMessage(jobsKanbanBoardMessages.loadingBoardAriaLabel)}
    >
      <div className="flex h-full min-w-max gap-3">
        {boardStatusColumns.map((status) => (
          <BoardColumnSkeleton
            key={status}
            columnKey={status}
            label={intl.formatMessage(getJobStatusMessage(status))}
          />
        ))}
      </div>
    </div>
  );
}

function groupJobsIntoColumns(jobs: JobRow[]): BoardColumnData[] {
  const jobsByStatus = new Map<KanbanStatus, JobRow[]>(
    boardStatusColumns.map((status) => [status, []]),
  );
  const unknownStatusJobs: JobRow[] = [];

  for (const job of jobs) {
    const status = job.status as string;
    if (isKanbanStatus(status)) {
      jobsByStatus.get(status)?.push(job);
      continue;
    }

    if (process.env.NODE_ENV !== "production") {
      console.warn(`[JobsKanbanBoard] Unknown job status "${status}" for job ${job.id}`);
    }
    unknownStatusJobs.push(job);
  }

  const columns: BoardColumnData[] = boardStatusColumns.map((status) => ({
    key: status,
    jobs: sortBoardJobs(status, jobsByStatus.get(status) ?? []),
  }));

  if (unknownStatusJobs.length > 0) {
    columns.push({ key: "other", jobs: unknownStatusJobs });
  }

  return columns;
}

function toggleInSet<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {
  const next = new Set(set);
  if (next.has(value)) {
    next.delete(value);
  } else {
    next.add(value);
  }
  return next;
}

export function JobsKanbanBoard({
  buildJobDetailHref: buildDetailHref = buildJobDetailHref,
  emptyLabel,
  isLoading,
  jobs,
  now,
  organizationSlug,
  projectId,
  renderJobLink,
}: {
  buildJobDetailHref?: typeof buildJobDetailHref;
  emptyLabel: string;
  isLoading: boolean;
  jobs: JobRow[];
  now?: number;
  organizationSlug: string;
  projectId?: string;
  renderJobLink: JobsLinkRenderer;
}) {
  const intl = useIntl();
  const [collapsedColumns, setCollapsedColumns] = useState<ReadonlySet<ColumnKey>>(
    () => new Set(DEFAULT_COLLAPSED_COLUMNS),
  );
  const [expandedLimitColumns, setExpandedLimitColumns] = useState<ReadonlySet<ColumnKey>>(
    () => new Set(),
  );

  if (isLoading) {
    return <JobsKanbanBoardSkeleton />;
  }

  if (jobs.length === 0) {
    return (
      <Box
        borderRadius="panel"
        border="standard"
        background="surface"
        paddingX="2u"
        paddingY="6u"
        textAlign="center"
        textSize="small"
        textTone="subtle"
      >
        {emptyLabel}
      </Box>
    );
  }

  const columns = groupJobsIntoColumns(jobs);

  return (
    <div className={cn("overflow-x-auto pb-2", BOARD_HEIGHT_CLASS_NAME)}>
      <div className="flex h-full min-w-max gap-3">
        {columns.map((column) => {
          const label =
            column.key === "other"
              ? intl.formatMessage(jobsKanbanBoardMessages.otherColumn)
              : intl.formatMessage(getJobStatusMessage(column.key));
          const toggleCollapsed = () =>
            setCollapsedColumns((current) => toggleInSet(current, column.key));

          if (collapsedColumns.has(column.key)) {
            return (
              <CollapsedColumnRail
                key={column.key}
                columnKey={column.key}
                count={column.jobs.length}
                label={label}
                onExpand={toggleCollapsed}
              />
            );
          }

          return (
            <BoardColumn
              key={column.key}
              column={column}
              label={label}
              isLimitExpanded={expandedLimitColumns.has(column.key)}
              onCollapse={toggleCollapsed}
              onExpandLimit={() =>
                setExpandedLimitColumns((current) => toggleInSet(current, column.key))
              }
              buildJobDetailHref={buildDetailHref}
              now={now}
              organizationSlug={organizationSlug}
              projectId={projectId}
              renderJobLink={renderJobLink}
            />
          );
        })}
      </div>
    </div>
  );
}
