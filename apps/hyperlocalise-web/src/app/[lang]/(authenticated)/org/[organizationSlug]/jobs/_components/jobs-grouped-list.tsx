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
import { ProblemIcon } from "@/components/ui/app-icons";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Column } from "@/components/ui/layout/column";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, StatusMark } from "@/components/ui/status-badge";
import { createElement, useEffect, useMemo, useState } from "react";
import { CaretDownIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LanguageList } from "@/components/ui/language";
import { formatLocaleNameList } from "@/lib/i18n/locale-display-names.messages";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { cn } from "@/lib/primitives/cn";
import {
  formatJobFailureReason,
  readJobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";

import { JOB_STATUS_KINDS } from "./job-status-kind";
import { DueChip, JobAssignees, JobRowActions } from "./jobs-kanban-board";
import { jobsGroupedListMessages as messages } from "./jobs-grouped-list.messages";
import {
  formatJobKind,
  getJobTargetLocaleIds,
  getJobName,
  JobSourceLabel,
  type JobRow,
  type JobsLinkRenderer,
} from "./job-row";
import { getJobDisplayStatusMessage, jobsPageViewMessages } from "./jobs-page-view.messages";
import { buildJobDetailHref, isKanbanStatus, jobDueDate } from "./jobs-view-helpers";
import { JobUrgentBadge } from "./urgent-badge";

/** Ticks for bulk actions; the list shows checkboxes only when it is given one. */
export type JobsListSelection = {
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

function groupJobsByDate(jobs: JobRow[], now: number, timeZone?: string) {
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
  const groups = new Map<DateGroup, JobRow[]>();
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
  jobs: JobRow[];
  label: string;
  selection: JobsListSelection;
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
      className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm font-medium text-foreground hover:bg-accent-muted"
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

function jobFailureSummary(job: JobRow, intl: ReturnType<typeof useIntl>) {
  if (job.status !== "failed" && job.status !== "succeeded") return "";
  const details = readJobFailureDetails(job);
  return [
    job.status === "failed" && details.reason ? formatJobFailureReason(details.reason) : null,
    details.failedLocales.length > 0
      ? intl.formatMessage(jobsPageViewMessages.unfinishedLocales, {
          locales: formatLocaleNameList(intl, details.failedLocales),
        })
      : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

function JobListItemTitle({ job }: { job: JobRow }) {
  const intl = useIntl();
  const locales = getJobTargetLocaleIds(job);
  const failureSummary = jobFailureSummary(job, intl);

  return (
    <Box tagName="span" minWidth="0">
      <Row tagName="span" spacing="0.5u" alignY="center" constrainChildren={false} width="auto">
        <Text tagName="span" lineClamp={1} weight="medium" tone="content" size="inherit">
          {getJobName(job, intl)}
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
            {...jobsPageViewMessages.kindWithTaskId}
            values={{
              kind: formatJobKind(job, intl),
              taskId: job.externalTaskId ?? job.id,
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
function JobRowStatus({ job }: { job: JobRow }) {
  const intl = useIntl();
  const isKnown = isKanbanStatus(job.status);
  const kind = isKnown ? JOB_STATUS_KINDS[job.status] : "queued";
  const label = intl.formatMessage(isKnown ? getJobDisplayStatusMessage(job) : messages.otherGroup);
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
  buildDetailHref,
  isNew,
  job,
  now,
  organizationSlug,
  projectId,
  renderJobLink,
  selection,
  onSelect,
  showProject,
  showTime,
}: {
  buildDetailHref: typeof buildJobDetailHref;
  /** Just created: it flashes once. */
  isNew: boolean;
  job: JobRow;
  now: number;
  organizationSlug: string;
  projectId?: string;
  renderJobLink: JobsLinkRenderer;
  selection?: JobsListSelection;
  /** With `shiftKey`, every job from the last one ticked takes the same state. */
  onSelect: (jobId: string, selected: boolean, shiftKey: boolean) => void;
  showProject: boolean;
  showTime: boolean;
}) {
  const intl = useIntl();
  const detailHref = buildDetailHref(organizationSlug, projectId ?? job.projectId, job.id);
  const updated = new Date(job.updatedAt);
  const dueDate = jobDueDate(job);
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
          aria-label={intl.formatMessage(messages.selectJobAria, { name: getJobName(job, intl) })}
          onCheckedChange={(checked, { shiftKey }) => onSelect(job.id, checked === true, shiftKey)}
        />
      ) : null}
      <Column minWidth="8rem" alignY="center">
        {detailHref ? (
          renderJobLink({
            href: detailHref,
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
            {job.projectName ??
              job.projectId ??
              intl.formatMessage(jobsPageViewMessages.workspaceFallback)}
          </TypographyP>
          <JobSourceLabel job={job} compact />
        </div>
      ) : null}
      {job.externalAssignedUsers?.length ? <JobAssignees job={job} /> : null}
      <span
        className={cn(
          "shrink-0 justify-end tabular-nums @5xl:flex @5xl:w-24",
          dueDate ? "flex" : "hidden",
        )}
      >
        {dueDate ? <DueChip job={job} now={now} /> : null}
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
          "—"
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
        <JobRowActions
          buildJobDetailHref={buildDetailHref}
          job={job}
          organizationSlug={organizationSlug}
          projectId={projectId}
          renderJobLink={renderJobLink}
        />
      </Box>
    </div>
  );
}

export function JobsGroupedList({
  buildJobDetailHref: buildDetailHref = buildJobDetailHref,
  emptyLabel,
  isLoading,
  jobs,
  newJobIds,
  now,
  organizationSlug,
  projectId,
  renderJobLink,
  selection,
}: {
  buildJobDetailHref?: typeof buildJobDetailHref;
  emptyLabel: string;
  isLoading: boolean;
  jobs: JobRow[];
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  organizationSlug: string;
  projectId?: string;
  renderJobLink: JobsLinkRenderer;
  selection?: JobsListSelection;
}) {
  const intl = useIntl();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const clock = useListTime(now);
  const groups = useMemo(
    () => groupJobsByDate(jobs, clock, intl.timeZone),
    [jobs, clock, intl.timeZone],
  );
  const showProject = !projectId;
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
                      buildDetailHref={buildDetailHref}
                      isNew={newJobIds?.has(job.id) ?? false}
                      job={job}
                      now={clock}
                      showTime={group.date === "today" || group.date === "yesterday"}
                      organizationSlug={organizationSlug}
                      projectId={projectId}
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
