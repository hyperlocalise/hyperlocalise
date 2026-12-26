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
import { NoValue } from "@/components/ui/no-value";
import { createElement, useEffect, useMemo, useState } from "react";
import { ArrowRightIcon, CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ProblemIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge, StatusMark } from "@/components/ui/status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, TypographyP } from "@/components/ui/typography";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { cn } from "@/lib/primitives/cn";

import { JobActions } from "./describing-jobs/job-actions";
import { JobAssignees } from "./describing-jobs/job-assignees";
import { JobDueDate } from "./describing-jobs/job-due-date";
import { jobListMessages as messages } from "./job-list.messages";
import { isJobStatus, JOB_STATUS_KINDS } from "./job-status";
import type { JobLinkRenderer, TrackedJob } from "./tracked-job";
import { JobUrgentBadge } from "./urgent-badge";

/** Ticks for bulk actions; the list shows checkboxes only when it is given one. */
export type JobListSelection = {
  isSelected: (jobId: string) => boolean;
  count: number;
  onSetMany: (jobIds: readonly string[], selected: boolean) => void;
  disabled?: boolean;
};

type DateGroup = "today" | "yesterday" | "previousWeek" | "older";

function useListTime(now?: number) {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (now !== undefined) return;
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [now]);
  return now ?? clock;
}

function groupJobsByDate(jobs: TrackedJob[], now: number, timeZone?: string) {
  const calendar = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
  // Compare calendar dates, not elapsed hours across daylight-saving changes.
  function dayNumber(time: number) {
    const parts = calendar.formatToParts(time);
    const value = (type: "year" | "month" | "day") =>
      Number(parts.find((part) => part.type === type)?.value);
    return Date.UTC(value("year"), value("month") - 1, value("day")) / 86_400_000;
  }
  const today = dayNumber(now);
  const groups = new Map<DateGroup, TrackedJob[]>();
  const sorted = jobs
    .map((job) => {
      const time = Date.parse(job.updatedAt);
      return { job, time: Number.isFinite(time) ? time : -Infinity };
    })
    .sort((a, b) => b.time - a.time);
  for (const { job, time } of sorted) {
    const age = Number.isFinite(time) ? today - dayNumber(time) : Infinity;
    const key = age <= 0 ? "today" : age === 1 ? "yesterday" : age <= 7 ? "previousWeek" : "older";
    const group = groups.get(key);
    if (group) group.push(job);
    else groups.set(key, [job]);
  }
  return Array.from(groups, ([date, rows]) => ({ date, jobs: rows }));
}

function JobRowSkeleton() {
  return (
    <Box display="flex" alignY="center" spacing="1.5u" paddingX="1.5u" paddingY="1u">
      <Skeleton height={4} width={64} maxWidth="1/2" />
      <Skeleton height={4} width={16} align="end" />
      <Skeleton height={4} width={20} />
      <Skeleton height={4} width={10} />
    </Box>
  );
}

function GroupSelectCheckbox({
  jobs,
  label,
  selection,
}: {
  jobs: TrackedJob[];
  label: string;
  selection: JobListSelection;
}) {
  const intl = useIntl();
  const selectedCount = jobs.filter((job) => selection.isSelected(job.id)).length;
  const checked =
    selectedCount === 0 ? false : selectedCount === jobs.length ? true : "indeterminate";

  return (
    <Box paddingStart="1.5u">
      {" "}
      <Checkbox
        checked={checked}
        disabled={selection.disabled}
        aria-label={intl.formatMessage(messages.selectGroupAria, { date: label })}
        onCheckedChange={() =>
          selection.onSetMany(
            jobs.map((job) => job.id),
            checked !== true,
          )
        }
      />
    </Box>
  );
}

function DateGroupHeader({
  label,
  count,
  collapsed,
  onToggle,
}: {
  label: string;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const chevron = collapsed ? ArrowRightIcon : CaretDownIcon;

  return (
    <button
      type="button"
      className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm font-medium text-foreground pointer-coarse:min-h-11 hover:bg-accent-muted"
      aria-expanded={!collapsed}
      onClick={onToggle}
    >
      {createElement(chevron, { className: "size-3.5 text-muted-foreground" })}
      <Text tagName="span" size="inherit">
        {label}
      </Text>
      <Badge variant="outline" size="sm" numeric="tabular">
        {count}
      </Badge>
    </button>
  );
}

function jobFailureSummary(job: TrackedJob) {
  if (job.status !== "failed" && job.status !== "succeeded") return "";
  return [job.status === "failed" ? job.failureReason : null, job.unfinishedLocales]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

function JobListItemTitle({ job }: { job: TrackedJob }) {
  const { locales } = job;
  const failureSummary = jobFailureSummary(job);

  return (
    <Box tagName="span" minWidth="0">
      <Row tagName="span" spacing="0.5u" alignY="center" constrainChildren={false} width="auto">
        <Text tagName="span" lineClamp={1} weight="medium" tone="content" size="inherit">
          {job.name}
        </Text>
        <JobUrgentBadge job={job} />
      </Row>
      <Box tagName="span" display="block" paddingTop="0.25u">
        <Text
          tagName="span"
          display="block"
          lineClamp={1}
          size="xsmall"
          weight="regular"
          tone="subtle"
        >
          <FormattedMessage
            {...messages.kindWithTaskId}
            values={{
              kind: job.kind,
              taskId: job.taskId,
            }}
          />
          {locales.length ? (
            <>
              {" "}
              · <LanguageList locales={locales} show="code" limit={4} />
            </>
          ) : null}
        </Text>
      </Box>
      {failureSummary ? (
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-normal text-destructive" />
            }
          >
            <ProblemIcon aria-hidden className="size-3.5 shrink-0" weight="fill" />
            <Text tagName="span" lineClamp={1} size="inherit">
              {failureSummary}
            </Text>
          </TooltipTrigger>
          <TooltipContent>{failureSummary}</TooltipContent>
        </Tooltip>
      ) : null}
    </Box>
  );
}

/** The status with its name, or only its circle where the row is too narrow for both. */
function JobRowStatus({ job }: { job: TrackedJob }) {
  const intl = useIntl();
  const kind = isJobStatus(job.status) ? JOB_STATUS_KINDS[job.status] : "queued";
  const label = job.statusLabel ?? intl.formatMessage(messages.otherGroup);
  return (
    <>
      <Tooltip>
        <TooltipTrigger render={<span className="flex shrink-0 @2xl:hidden" />}>
          <StatusMark status={kind} label={label} />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <span className="hidden w-36 min-w-0 shrink-0 @2xl:flex">
        <StatusBadge status={kind} maxWidth="full">
          {label}
        </StatusBadge>
      </span>
    </>
  );
}

function JobListRow({
  isNew,
  job,
  now,
  renderJobLink,
  selection,
  onSelect,
  showProject,
  showTime,
}: {
  /** Just created: it flashes once. */
  isNew: boolean;
  job: TrackedJob;
  now: number;
  renderJobLink: JobLinkRenderer;
  selection?: JobListSelection;
  /** With `shiftKey`, every job from the last one ticked takes the same state. */
  onSelect: (jobId: string, selected: boolean, shiftKey: boolean) => void;
  showProject: boolean;
  showTime: boolean;
}) {
  const intl = useIntl();
  const updated = new Date(job.updatedAt);
  const isSelected = selection?.isSelected(job.id) ?? false;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm",
        isSelected ? "bg-primary-muted/40" : "hover:bg-accent-muted",
        isNew && "animate-suggestion-flash motion-reduce:animate-none",
      )}
      data-selected={isSelected || undefined}
    >
      {selection ? (
        <Checkbox
          checked={isSelected}
          disabled={selection.disabled}
          aria-label={intl.formatMessage(messages.selectJobAria, { name: job.name })}
          onCheckedChange={(checked, { shiftKey }) => onSelect(job.id, checked === true, shiftKey)}
        />
      ) : null}
      <Column minWidth="8rem" alignY="center">
        {job.detailHref ? (
          renderJobLink({
            href: job.detailHref,
            kind: "title",
            children: <JobListItemTitle job={job} />,
          })
        ) : (
          <Box minWidth="0" paddingX="0" paddingY="0.5u">
            <JobListItemTitle job={job} />
          </Box>
        )}
      </Column>
      <JobRowStatus job={job} />
      {showProject ? (
        <div className="hidden w-36 min-w-0 @5xl:block">
          <TypographyP lineClamp={1} size="small">
            {job.projectName ?? intl.formatMessage(messages.workspaceFallback)}
          </TypographyP>
          {job.source.label}
        </div>
      ) : null}
      {job.assigneeNames.length > 0 ? <JobAssignees job={job} /> : null}
      <span
        className={cn("shrink-0 justify-end @5xl:flex @5xl:w-32", job.dueDate ? "flex" : "hidden")}
      >
        {job.dueDate ? <JobDueDate job={job} now={now} /> : null}
      </span>
      <Column
        tagName="span"
        width="5rem"
        alignY="center"
        textAlign="end"
        textNumeric="tabular"
        textSize="xsmall"
        textTone="subtle"
      >
        {Number.isNaN(updated.getTime()) ? (
          <NoValue />
        ) : (
          <Tooltip>
            <TooltipTrigger render={<time dateTime={job.updatedAt} />}>
              {showTime
                ? intl.formatTime(updated)
                : intl.formatDate(updated, {
                    day: "numeric",
                    month: "short",
                    year:
                      intl.formatDate(updated, { year: "numeric" }) ===
                      intl.formatDate(now, { year: "numeric" })
                        ? undefined
                        : "numeric",
                  })}
            </TooltipTrigger>
            <TooltipContent>
              {intl.formatDate(updated, { dateStyle: "medium", timeStyle: "short" })}
            </TooltipContent>
          </Tooltip>
        )}
      </Column>
      <Box pushToEnd flexSize="fixed">
        <JobActions job={job} renderJobLink={renderJobLink} />
      </Box>
    </div>
  );
}

export function JobList({
  emptyLabel,
  isLoading,
  jobs,
  newJobIds,
  now,
  renderJobLink,
  selection,
  showProject,
}: {
  emptyLabel: string;
  isLoading: boolean;
  jobs: TrackedJob[];
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  renderJobLink: JobLinkRenderer;
  selection?: JobListSelection;
  /** Say which project each job is in, for a list of several projects. */
  showProject: boolean;
}) {
  const intl = useIntl();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const clock = useListTime(now);
  const groups = useMemo(
    () => groupJobsByDate(jobs, clock, intl.timeZone),
    [jobs, clock, intl.timeZone],
  );
  const select = useRangeSelection({
    // Jobs in a closed group are out of sight, so a range skips them.
    ids: groups.flatMap((group) => (collapsed[group.date] ? [] : group.jobs.map((job) => job.id))),
    selectedCount: selection?.count ?? 0,
    onSelect: (jobIds, selected) => selection?.onSetMany(jobIds, selected),
  });

  if (isLoading) {
    return (
      <Box
        role="status"
        overflow="hidden"
        borderRadius="panel"
        border="standard"
        background="surface"
        aria-busy="true"
        aria-label={intl.formatMessage(messages.loadingAria)}
      >
        <Box
          display="flex"
          alignY="center"
          spacing="1u"
          border="bottom"
          paddingX="1.5u"
          paddingY="1u"
        >
          <Skeleton shape="round" size={4} />
          <Skeleton height={4} width={24} />
        </Box>
        {Array.from({ length: 5 }).map((_, index) => (
          <JobRowSkeleton key={index} />
        ))}
      </Box>
    );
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

  return (
    <div className="@container overflow-hidden rounded-xl border bg-card">
      {groups.map((group, groupIndex) => {
        const isCollapsed = collapsed[group.date] ?? false;
        const label = intl.formatMessage(messages[group.date]);
        return (
          <section
            key={group.date}
            className={cn(groupIndex > 0 && "border-t")}
            data-date-group={group.date}
          >
            <Box display="flex" alignY="center" background="faint">
              {selection ? (
                <GroupSelectCheckbox jobs={group.jobs} label={label} selection={selection} />
              ) : null}
              <DateGroupHeader
                label={label}
                count={group.jobs.length}
                collapsed={isCollapsed}
                onToggle={() =>
                  setCollapsed((current) => ({ ...current, [group.date]: !isCollapsed }))
                }
              />
            </Box>
            {isCollapsed ? null : (
              <Box border="top" borderTone="faint">
                <Rows spacing="0" dividers="faint">
                  {group.jobs.map((job) => (
                    <JobListRow
                      key={job.id}
                      isNew={newJobIds?.has(job.id) ?? false}
                      job={job}
                      now={clock}
                      showTime={group.date === "today" || group.date === "yesterday"}
                      renderJobLink={renderJobLink}
                      selection={selection}
                      onSelect={select}
                      showProject={showProject}
                    />
                  ))}
                </Rows>
              </Box>
            )}
          </section>
        );
      })}
    </div>
  );
}
