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
import { createElement, useState } from "react";
import { CaretDownIcon, ArrowRightIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import {
  formatJobFailureReason,
  readJobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";

import { columnStyles, DueChip, JobRowActions } from "./jobs-kanban-board";
import { jobsGroupedListMessages as messages } from "./jobs-grouped-list.messages";
import {
  formatJobKind,
  formatRelativeTime,
  getJobName,
  JobSourceLabel,
  taskDetailSummary,
  type JobRow,
  type JobsLinkRenderer,
} from "./jobs-page-view";
import {
  getJobDisplayStatusMessage,
  getJobStatusMessage,
  jobsPageViewMessages,
} from "./jobs-page-view.messages";
import {
  buildJobDetailHref,
  isKanbanStatus,
  jobDueDate,
  kanbanStatusColumns,
  type KanbanStatus,
} from "./jobs-view-helpers";

/** Ticks for bulk actions; the list shows checkboxes only when it is given one. */
export type JobsListSelection = {
  isSelected: (jobId: string) => boolean;
  onToggle: (jobId: string) => void;
  onSetMany: (jobIds: readonly string[], selected: boolean) => void;
  disabled?: boolean;
};

type JobStatusGroup = {
  status: KanbanStatus | "other";
  jobs: JobRow[];
  count: number;
};

function JobRowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <Skeleton className="h-4 w-64 max-w-[50%]" />
      <Skeleton className="ms-auto h-4 w-16" />
      <Skeleton className="h-4 w-20" />
      <Skeleton className="h-4 w-10" />
    </div>
  );
}

function groupJobsByStatus(jobs: JobRow[], activeStatus?: string): JobStatusGroup[] {
  const grouped = new Map<string, JobRow[]>();
  for (const status of kanbanStatusColumns) {
    grouped.set(status, []);
  }
  const unknown: JobRow[] = [];

  for (const job of jobs) {
    if (isKanbanStatus(job.status)) {
      grouped.get(job.status)?.push(job);
      continue;
    }
    unknown.push(job);
  }

  const statuses = activeStatus
    ? kanbanStatusColumns.filter((status) => status === activeStatus)
    : kanbanStatusColumns;

  const groups: JobStatusGroup[] = statuses.flatMap((status) => {
    const groupJobs = grouped.get(status) ?? [];
    if (groupJobs.length === 0) {
      return [];
    }
    return [{ status, jobs: groupJobs, count: groupJobs.length }];
  });

  if (!activeStatus && unknown.length > 0) {
    groups.push({ status: "other", jobs: unknown, count: unknown.length });
  }

  return groups;
}

function GroupSelectCheckbox({
  jobs,
  label,
  selection,
}: {
  jobs: JobRow[];
  label: string;
  selection: JobsListSelection;
}) {
  const intl = useIntl();
  const selectedCount = jobs.filter((job) => selection.isSelected(job.id)).length;
  const checked =
    selectedCount === 0 ? false : selectedCount === jobs.length ? true : "indeterminate";

  return (
    <Checkbox
      className="ms-3"
      checked={checked}
      disabled={selection.disabled}
      aria-label={intl.formatMessage(messages.selectGroupAria, { status: label })}
      onCheckedChange={() =>
        selection.onSetMany(
          jobs.map((job) => job.id),
          checked !== true,
        )
      }
    />
  );
}

function statusGroupLabel(status: JobStatusGroup["status"], intl: ReturnType<typeof useIntl>) {
  return status === "other"
    ? intl.formatMessage(messages.otherGroup)
    : intl.formatMessage(getJobStatusMessage(status));
}

function StatusGroupHeader({
  status,
  count,
  collapsed,
  onToggle,
}: {
  status: JobStatusGroup["status"];
  count: number;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const intl = useIntl();
  const label = statusGroupLabel(status, intl);
  const chevron = collapsed ? ArrowRightIcon : CaretDownIcon;
  const style = columnStyles[status];

  return (
    <button
      type="button"
      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-foreground hover:bg-muted/40"
      aria-expanded={!collapsed}
      aria-label={intl.formatMessage(
        collapsed ? messages.expandGroupAria : messages.collapseGroupAria,
        {
          status: label,
        },
      )}
      onClick={onToggle}
    >
      {createElement(chevron, { className: "size-3.5 text-muted-foreground" })}
      {createElement(style.icon, {
        "aria-hidden": true,
        className: cn("size-4 shrink-0", style.iconClassName),
        weight: style.iconWeight,
      })}
      <span>{label}</span>
      <span
        className={cn(
          "rounded-full px-1.5 py-0.5 text-xs leading-none tabular-nums",
          style.countClassName,
        )}
      >
        {count}
      </span>
    </button>
  );
}

function jobFailureSummary(job: JobRow, intl: ReturnType<typeof useIntl>) {
  if (job.status !== "failed") return "";
  const details = readJobFailureDetails(job);
  return [
    details.reason ? formatJobFailureReason(details.reason) : null,
    details.failedLocales.length > 0
      ? intl.formatMessage(jobsPageViewMessages.unfinishedLocales, {
          locales: details.failedLocales.join(", "),
        })
      : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

function JobListItemTitle({ job }: { job: JobRow }) {
  const intl = useIntl();
  const failureSummary = jobFailureSummary(job, intl);

  return (
    <span className="min-w-0">
      <span className="block truncate font-medium text-foreground">{getJobName(job, intl)}</span>
      <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
        <FormattedMessage
          {...jobsPageViewMessages.kindWithTaskId}
          values={{
            kind: formatJobKind(job, intl),
            taskId: job.externalTaskId ?? job.id,
          }}
        />
      </span>
      {failureSummary ? (
        <span
          className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-normal text-destructive"
          title={failureSummary}
        >
          <WarningIcon aria-hidden className="size-3.5 shrink-0" weight="fill" />
          <span className="truncate">{failureSummary}</span>
        </span>
      ) : null}
    </span>
  );
}

function JobListRow({
  buildDetailHref,
  job,
  now,
  organizationSlug,
  projectId,
  renderJobLink,
  selection,
  showProject,
}: {
  buildDetailHref: typeof buildJobDetailHref;
  job: JobRow;
  now?: number;
  organizationSlug: string;
  projectId?: string;
  renderJobLink: JobsLinkRenderer;
  selection?: JobsListSelection;
  showProject: boolean;
}) {
  const intl = useIntl();
  const detailHref = buildDetailHref(organizationSlug, projectId ?? job.projectId, job.id);
  const summary = taskDetailSummary(job, intl);
  const dueDate = jobDueDate(job);
  const isSelected = selection?.isSelected(job.id) ?? false;
  const statusStyle = columnStyles[isKanbanStatus(job.status) ? job.status : "other"];
  const statusLabel = isKanbanStatus(job.status)
    ? intl.formatMessage(getJobDisplayStatusMessage(job))
    : intl.formatMessage(messages.otherGroup);

  return (
    <div
      className={cn(
        "flex items-center gap-3 px-3 py-2 text-sm hover:bg-muted/30",
        isSelected && "bg-muted/40",
      )}
      data-selected={isSelected || undefined}
    >
      {selection ? (
        <Checkbox
          checked={isSelected}
          disabled={selection.disabled}
          aria-label={intl.formatMessage(messages.selectJobAria, { name: getJobName(job, intl) })}
          onCheckedChange={() => selection.onToggle(job.id)}
        />
      ) : null}
      <span className="shrink-0" title={statusLabel}>
        {createElement(statusStyle.icon, {
          "aria-label": statusLabel,
          className: cn("size-4", statusStyle.iconClassName),
          weight: statusStyle.iconWeight,
        })}
      </span>
      <div className="min-w-0 flex-1">
        {detailHref ? (
          renderJobLink({
            href: detailHref,
            kind: "title",
            children: <JobListItemTitle job={job} />,
          })
        ) : (
          <div className="min-w-0 px-0 py-1">
            <JobListItemTitle job={job} />
          </div>
        )}
      </div>
      <div className="hidden shrink-0 sm:block">
        <JobSourceLabel job={job} compact />
      </div>
      {showProject ? (
        <TypographyP
          className="hidden max-w-[7rem] min-w-0 md:block"
          lineClamp={1}
          size="small"
          tone="subtle"
        >
          {job.projectName ??
            job.projectId ??
            intl.formatMessage(jobsPageViewMessages.workspaceFallback)}
        </TypographyP>
      ) : null}
      <span
        className="hidden max-w-[10rem] min-w-0 truncate text-muted-foreground lg:inline"
        title={summary}
      >
        {summary}
      </span>
      {dueDate ? (
        <span className="flex min-w-[4.75rem] shrink-0 justify-end tabular-nums">
          <DueChip job={job} now={now} />
        </span>
      ) : (
        <time
          className="min-w-[4.75rem] shrink-0 text-end text-muted-foreground tabular-nums"
          dateTime={job.updatedAt}
          title={formatRelativeTime(job.updatedAt, now)}
        >
          {formatRelativeTime(job.updatedAt, now)}
        </time>
      )}
      <div className="shrink-0">
        <JobRowActions
          buildJobDetailHref={buildDetailHref}
          job={job}
          organizationSlug={organizationSlug}
          projectId={projectId}
          renderJobLink={renderJobLink}
        />
      </div>
    </div>
  );
}

export function JobsGroupedList({
  buildJobDetailHref: buildDetailHref = buildJobDetailHref,
  emptyLabel,
  isLoading,
  jobs,
  now,
  organizationSlug,
  projectId,
  renderJobLink,
  activeStatus,
  selection,
}: {
  buildJobDetailHref?: typeof buildJobDetailHref;
  emptyLabel: string;
  isLoading: boolean;
  jobs: JobRow[];
  now?: number;
  organizationSlug: string;
  projectId?: string;
  renderJobLink: JobsLinkRenderer;
  activeStatus?: string;
  selection?: JobsListSelection;
}) {
  const intl = useIntl();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const groups = groupJobsByStatus(jobs, activeStatus);
  const hideHeaders = Boolean(activeStatus);
  const showProject = !projectId;

  if (isLoading) {
    return (
      <div
        className="overflow-hidden rounded-xl border bg-card"
        aria-busy="true"
        aria-label={intl.formatMessage(messages.loadingAria)}
      >
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <Skeleton className="size-4 rounded-full" />
          <Skeleton className="h-4 w-24" />
        </div>
        {Array.from({ length: 5 }).map((_, index) => (
          <JobRowSkeleton key={index} />
        ))}
      </div>
    );
  }

  if (jobs.length === 0) {
    return (
      <div className="rounded-xl border bg-card px-4 py-12 text-center text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {groups.map((group, groupIndex) => {
        const isCollapsed = hideHeaders ? false : (collapsed[group.status] ?? false);
        return (
          <section
            key={group.status}
            className={cn(groupIndex > 0 && "border-t")}
            data-status-group={group.status}
          >
            {hideHeaders && !selection ? null : (
              <div
                className={cn(
                  "flex items-center",
                  !hideHeaders && columnStyles[group.status].surfaceClassName,
                )}
              >
                {selection ? (
                  <GroupSelectCheckbox
                    jobs={group.jobs}
                    label={statusGroupLabel(group.status, intl)}
                    selection={selection}
                  />
                ) : null}
                {hideHeaders ? (
                  <span className="px-3 py-2 text-sm text-muted-foreground">
                    <FormattedMessage {...messages.selectAllLabel} />
                  </span>
                ) : (
                  <StatusGroupHeader
                    status={group.status}
                    count={group.count}
                    collapsed={isCollapsed}
                    onToggle={() =>
                      setCollapsed((current) => ({
                        ...current,
                        [group.status]: !isCollapsed,
                      }))
                    }
                  />
                )}
              </div>
            )}
            {isCollapsed ? null : (
              <div className={cn((!hideHeaders || selection) && "border-t border-border/60")}>
                {group.jobs.map((job) => (
                  <JobListRow
                    key={job.id}
                    buildDetailHref={buildDetailHref}
                    job={job}
                    now={now}
                    organizationSlug={organizationSlug}
                    projectId={projectId}
                    renderJobLink={renderJobLink}
                    selection={selection}
                    showProject={showProject}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
