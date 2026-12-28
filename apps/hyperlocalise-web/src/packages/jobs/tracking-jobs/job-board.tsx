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
import { ArrowsInLineHorizontalIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ProblemIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  ROW_MENU_OPEN_CLASS_NAME,
  RowMenu,
  RowMenuButton,
  type RowMenuContent,
} from "@/components/ui/row-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";

import { jobActionsMessages } from "./describing-jobs/job-actions.messages";
import { JobAssignees } from "./describing-jobs/job-assignees";
import { JobDueDate } from "./describing-jobs/job-due-date";
import { jobBoardMessages as messages } from "./job-board.messages";
import { useJobRowMenu, type JobMenuEditing } from "./job-row-menu";
import { sortBoardJobs } from "./job-order";
import {
  isClosedJobStatus,
  isJobStatus,
  JOB_STATUS_STYLES,
  JOB_STATUSES,
  type JobStatus,
  type JobStatusKey,
} from "./job-status";
import { getJobStatusMessage } from "./job-status.messages";
import type { JobLinkRenderer, TrackedJob } from "./tracked-job";
import { JobUrgentBadge } from "./urgent-badge";

/** The line at the top of a column. */
const COLUMN_ACCENTS: Record<JobStatusKey, string> = {
  queued: "border-t-neutral",
  running: "border-t-info",
  waiting_for_review: "border-t-warning",
  failed: "border-t-destructive",
  succeeded: "border-t-success",
  cancelled: "border-t-neutral-border",
  other: "border-t-neutral-border",
};

const BOARD_HEIGHT_CLASS_NAME = "h-[calc(100dvh-16rem)] min-h-[28rem]";
const COLUMN_WIDTH_CLASS_NAME = "w-76";
const DEFAULT_COLLAPSED_COLUMNS: readonly JobStatusKey[] = ["cancelled"];
const CLOSED_COLUMN_VISIBLE_LIMIT = 20;
const MAX_VISIBLE_LOCALES = 2;

type BoardColumnData = {
  key: JobStatusKey;
  jobs: TrackedJob[];
};

type CardSharedProps = {
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  renderJobLink: JobLinkRenderer;
  /** The menu of a job. */
  menuOf: (job: TrackedJob) => RowMenuContent;
  showProject: boolean;
};

function JobBoardCard({
  job,
  newJobIds,
  now,
  renderJobLink,
  menuOf,
  showProject,
}: CardSharedProps & { job: TrackedJob }) {
  const intl = useIntl();
  const { detailHref, editorHref, locales, name } = job;
  const openEditorLabel = intl.formatMessage(jobActionsMessages.openEditor);
  const failureSummary = [job.failureReason, job.unfinishedLocales]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const hasAssignees = job.assigneeNames.length > 0 || job.isAgent;
  const hasMeta = locales.length > 0 || Boolean(job.dueDate) || hasAssignees || showProject;

  return (
    <RowMenu {...menuOf(job)}>
      <article
        className={cn(
          ROW_MENU_OPEN_CLASS_NAME,
          "group relative rounded-lg border bg-background p-3 shadow-resting transition-[border-color,box-shadow] duration-feedback hover:shadow-resting",
          job.status === "failed"
            ? "border-destructive-border hover:border-destructive-border"
            : "border-border hover:border-foreground/25",
          newJobIds?.has(job.id) && "animate-suggestion-flash motion-reduce:animate-none",
        )}
      >
        {detailHref
          ? renderJobLink({
              href: detailHref,
              kind: "card",
              ariaLabel: intl.formatMessage(messages.openJob, { name }),
              className:
                "absolute inset-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              children: null,
            })
          : null}

        <Row spacing="1u" alignY="center" width="auto">
          <Tooltip>
            <TooltipTrigger render={<Box tagName="span" flexSize="fixed" />}>
              {job.source.mark}
            </TooltipTrigger>
            <TooltipContent>{job.source.name}</TooltipContent>
          </Tooltip>
          <Text
            tagName="span"
            minWidth="0"
            flexSize="grow"
            lineClamp={1}
            size="xsmall"
            tone="subtle"
          >
            <FormattedMessage
              {...messages.kindWithTaskId}
              values={{
                kind: job.kind,
                taskId: job.taskId,
              }}
            />
          </Text>
          <JobUrgentBadge job={job} />
          {editorHref
            ? renderJobLink({
                href: editorHref,
                kind: "card-content-editor",
                ariaLabel: openEditorLabel,
                children: <VisuallyHidden>{openEditorLabel}</VisuallyHidden>,
              })
            : null}
          <RowMenuButton />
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
                  paddingTop="0.5u"
                />
              }
            >
              <ProblemIcon className="mt-px size-3.5 shrink-0" weight="fill" />
              <Text tagName="span" lineClamp={2} size="inherit">
                {failureSummary}
              </Text>
            </TooltipTrigger>
            <TooltipContent>{failureSummary}</TooltipContent>
          </Tooltip>
        ) : null}

        {hasMeta ? (
          <Box display="flex" alignY="center" spacing="1u" paddingTop="1u">
            {locales.length > 0 ? (
              <Text tagName="span" minWidth="0" size="xsmall" tone="subtle">
                <LanguageList locales={locales} show="code" limit={MAX_VISIBLE_LOCALES} />
              </Text>
            ) : null}
            {showProject ? (
              <Text tagName="span" minWidth="0" lineClamp={1} size="xxsmall" tone="subtle">
                {job.projectName ?? intl.formatMessage(messages.workspaceFallback)}
              </Text>
            ) : null}
            <Box tagName="span" flexSize="grow" />
            {job.dueDate ? <JobDueDate job={job} now={now} /> : null}
            <JobAssignees job={job} />
          </Box>
        ) : null}
      </article>
    </RowMenu>
  );
}

function CollapsedColumnRail({
  columnKey,
  count,
  label,
  onExpand,
}: {
  columnKey: JobStatusKey;
  count: number;
  label: string;
  onExpand: () => void;
}) {
  const style = JOB_STATUS_STYLES[columnKey];
  const Icon = style.icon;

  return (
    <button
      type="button"
      onClick={onExpand}
      aria-expanded={false}
      className={cn(
        "flex h-full w-11 shrink-0 flex-col items-center gap-3 rounded-xl border border-t-2 border-border bg-muted-faint py-3 transition-colors hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none",
        COLUMN_ACCENTS[columnKey],
      )}
    >
      <Icon className={cn("size-4", style.iconClassName)} />
      <Badge intent={style.countIntent} appearance="muted" size="sm" numeric="tabular">
        {count}
      </Badge>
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
  const style = JOB_STATUS_STYLES[column.key];
  const Icon = style.icon;
  const isClosedColumn = isClosedJobStatus(column.key);
  const isLimited =
    isClosedColumn && !isLimitExpanded && column.jobs.length > CLOSED_COLUMN_VISIBLE_LIMIT;
  const visibleJobs = isLimited ? column.jobs.slice(0, CLOSED_COLUMN_VISIBLE_LIMIT) : column.jobs;

  return (
    <section
      aria-label={intl.formatMessage(messages.columnAriaLabel, {
        status: label,
        count: column.jobs.length,
      })}
      data-board-column={column.key}
      className={cn(
        "group/column flex h-full shrink-0 flex-col rounded-xl border border-t-2 border-border bg-muted-faint",
        COLUMN_WIDTH_CLASS_NAME,
        COLUMN_ACCENTS[column.key],
      )}
    >
      <Box
        tagName="header"
        display="flex"
        alignY="center"
        spacing="1u"
        paddingX="1.5u"
        paddingTop="1u"
        paddingBottom="1u"
      >
        <Icon className={cn("size-4 shrink-0", style.iconClassName)} />
        <Title tagName="h2" lineClamp={1} typographyRole="group-title" tone="content">
          {label}
        </Title>
        <Badge intent={style.countIntent} appearance="muted" size="sm" numeric="tabular">
          {column.jobs.length}
        </Badge>
        <Button
          type="button"
          variant="quiet"
          size="icon-xs"
          selfAlign="end"
          aria-label={intl.formatMessage(messages.collapseColumn, { status: label })}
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
                <FormattedMessage {...messages.noJobs} />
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
              {...messages.showMore}
              values={{ count: column.jobs.length - CLOSED_COLUMN_VISIBLE_LIMIT }}
            />
          </Button>
        ) : null}
      </Box>
    </section>
  );
}

function BoardColumnSkeleton({ columnKey, label }: { columnKey: JobStatus; label: string }) {
  const style = JOB_STATUS_STYLES[columnKey];
  const Icon = style.icon;

  if (DEFAULT_COLLAPSED_COLUMNS.includes(columnKey)) {
    return (
      <div
        className={cn(
          "flex h-full w-11 shrink-0 flex-col items-center gap-3 rounded-xl border border-t-2 border-border bg-muted-faint py-3",
          COLUMN_ACCENTS[columnKey],
        )}
      >
        <Icon className={cn("size-4", style.iconClassName)} />
        <Skeleton shape="round" height={4} width={5} />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-full shrink-0 flex-col rounded-xl border border-t-2 border-border bg-muted-faint",
        COLUMN_WIDTH_CLASS_NAME,
        COLUMN_ACCENTS[columnKey],
      )}
    >
      <Box
        display="flex"
        alignY="center"
        spacing="1u"
        paddingX="1.5u"
        paddingTop="1u"
        paddingBottom="1u"
      >
        <Icon className={cn("size-4 shrink-0", style.iconClassName)} />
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
            spacing="1u"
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

function JobBoardSkeleton() {
  const intl = useIntl();

  return (
    <div
      role="status"
      className={cn("overflow-hidden pb-2", BOARD_HEIGHT_CLASS_NAME)}
      aria-busy="true"
      aria-label={intl.formatMessage(messages.loadingBoardAriaLabel)}
    >
      <div className="flex h-full min-w-max gap-3">
        {JOB_STATUSES.map((status) => (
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

function groupJobsIntoColumns(jobs: TrackedJob[]): BoardColumnData[] {
  const jobsByStatus = new Map<JobStatus, TrackedJob[]>(JOB_STATUSES.map((status) => [status, []]));
  const unknownStatusJobs: TrackedJob[] = [];

  for (const job of jobs) {
    const { status } = job;
    if (isJobStatus(status)) {
      jobsByStatus.get(status)?.push(job);
      continue;
    }

    if (process.env.NODE_ENV !== "production") {
      console.warn(`[JobBoard] Unknown job status "${status}" for job ${job.id}`);
    }
    unknownStatusJobs.push(job);
  }

  const columns: BoardColumnData[] = JOB_STATUSES.map((status) => ({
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

export function JobBoard({
  emptyLabel,
  isLoading,
  jobs,
  newJobIds,
  now,
  renderJobLink,
  editing,
  showProject,
}: {
  /** Stands in for the jobs when a search or filters leave none. */
  emptyLabel: ReactNode;
  isLoading: boolean;
  jobs: TrackedJob[];
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  renderJobLink: JobLinkRenderer;
  /** What the menu of a job can change. */
  editing?: (jobId: string) => JobMenuEditing | null;
  /** Say which project each job is in, for a board of several projects. */
  showProject: boolean;
}) {
  const intl = useIntl();
  const menuOf = useJobRowMenu({ renderJobLink, editing });
  const [collapsedColumns, setCollapsedColumns] = useState<ReadonlySet<JobStatusKey>>(
    () => new Set(DEFAULT_COLLAPSED_COLUMNS),
  );
  const [expandedLimitColumns, setExpandedLimitColumns] = useState<ReadonlySet<JobStatusKey>>(
    () => new Set(),
  );

  if (isLoading) {
    return <JobBoardSkeleton />;
  }

  if (jobs.length === 0) {
    return (
      <Box
        borderRadius="panel"
        border="standard"
        background="surface"
        paddingX="2u"
        paddingY="1u"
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
              ? intl.formatMessage(messages.otherColumn)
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
              newJobIds={newJobIds}
              now={now}
              renderJobLink={renderJobLink}
              menuOf={menuOf}
              showProject={showProject}
            />
          );
        })}
      </div>
    </div>
  );
}
