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
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { NoValue } from "@/components/ui/no-value";
import { RowMenu, RowMenuButton, type RowMenuContent } from "@/components/ui/row-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import {
  TableColumnHead,
  TableColumnWidths,
  useTableColumnControls,
  type TableControlledColumn,
} from "@/components/ui/table-column-head";
import {
  TABLE_COLUMN_REM,
  tableColumnWidths,
  LANGUAGES_COLUMN_SIZE,
  type TableSort,
} from "@/components/ui/table-column-layout";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { TableRowSizeProvider, useTableLayout } from "@/components/ui/use-table-layout";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useRangeSelection } from "@/hooks/use-range-selection";

import { jobActionsMessages } from "./describing-jobs/job-actions.messages";
import { JobAssignees } from "./describing-jobs/job-assignees";
import { JobDueDate } from "./describing-jobs/job-due-date";
import {
  JobNumberFacts,
  JobOpenComments,
  JobProgress,
  JobWords,
} from "./describing-jobs/job-numbers";
import { JobRowName } from "./describing-jobs/job-row-name";
import { jobListMessages as messages } from "./job-list.messages";
import { isJobNumberColumn } from "./job-number-columns";
import { useJobRowMenu, type JobMenuEditing } from "./job-row-menu";
import { isJobSortColumn, NEWEST_JOBS_FIRST, sortJobs } from "./job-sort";
import { isJobStatus, JOB_STATUS_KINDS } from "./job-status";
import { jobTableMessages } from "./job-table.messages";
import type { JobLinkRenderer, TrackedJob } from "./tracked-job";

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

/** Jobs that are in the order of the day they last changed, a group for each. */
function groupJobsByDate(jobs: readonly TrackedJob[], now: number, timeZone?: string) {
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
  for (const job of jobs) {
    const time = Date.parse(job.updatedAt);
    const age = Number.isFinite(time) ? today - dayNumber(time) : Infinity;
    const key = age <= 0 ? "today" : age === 1 ? "yesterday" : age <= 7 ? "previousWeek" : "older";
    const group = groups.get(key);
    if (group) group.push(job);
    else groups.set(key, [job]);
  }
  return Array.from(groups, ([date, rows]) => ({ date, jobs: rows }));
}

type JobColumnId =
  | "name"
  | "status"
  | "project"
  | "assignees"
  | "languages"
  | "words"
  | "progress"
  | "comments"
  | "due"
  | "updated"
  | "actions";

type JobColumn = TableControlledColumn & {
  id: JobColumnId;
  label: string;
  width: keyof typeof TABLE_COLUMN_REM;
};

/** The columns of the list, for the list and for the menu above it. */
export function useJobListColumns({
  showProject,
  showNumbers = true,
}: {
  showProject: boolean;
  /** Off for the jobs of a TMS, whose strings we don't have to count. */
  showNumbers?: boolean;
}): JobColumn[] {
  const intl = useIntl();
  const columns: JobColumn[] = [
    { id: "name", label: intl.formatMessage(jobTableMessages.job), primary: true, width: "fill" },
    {
      id: "status",
      kind: "status",
      label: intl.formatMessage(jobTableMessages.status),
      width: "medium",
      minRem: 9.5,
    },
    {
      id: "project",
      label: intl.formatMessage(jobTableMessages.project),
      width: "compact",
      minRem: 6,
    },
    { id: "assignees", label: intl.formatMessage(jobTableMessages.assignees), width: "narrow" },
    {
      id: "languages",
      label: intl.formatMessage(jobTableMessages.languages),
      ...LANGUAGES_COLUMN_SIZE,
    },
    {
      id: "words",
      kind: "number",
      optional: true,
      label: intl.formatMessage(jobTableMessages.words),
      width: "narrow",
    },
    {
      id: "progress",
      kind: "number",
      optional: true,
      label: intl.formatMessage(jobTableMessages.progress),
      width: "narrow",
    },
    {
      id: "comments",
      kind: "number",
      optional: true,
      label: intl.formatMessage(jobTableMessages.openComments),
      width: "compact",
      minRem: 7.75,
    },
    {
      id: "due",
      kind: "date",
      label: intl.formatMessage(jobTableMessages.due),
      width: "compact",
    },
    {
      id: "updated",
      kind: "date",
      label: intl.formatMessage(jobTableMessages.updated),
      width: "narrow",
    },
    {
      id: "actions",
      label: intl.formatMessage(jobTableMessages.actions),
      actions: true,
      width: "compact",
    },
  ];
  return columns.filter(({ id }) =>
    id === "project" ? showProject : showNumbers || !isJobNumberColumn(id),
  );
}

/** The list keeps the same columns as the table of jobs with their fields (`useFieldTable`). */
export const JOB_LIST_TABLE_ID = "jobs";

export const useJobListLayout = () => useTableLayout(JOB_LIST_TABLE_ID);

function JobStatusBadge({ job }: { job: TrackedJob }) {
  const intl = useIntl();
  return (
    <StatusBadge
      status={isJobStatus(job.status) ? JOB_STATUS_KINDS[job.status] : "queued"}
      maxWidth="full"
    >
      {job.statusLabel ?? intl.formatMessage(messages.otherGroup)}
    </StatusBadge>
  );
}

/** The time for a job of today or yesterday, or else the day. All of it shows on hover. */
function JobUpdated({ job, now, showTime }: { job: TrackedJob; now: number; showTime: boolean }) {
  const intl = useIntl();
  const updated = new Date(job.updatedAt);
  if (Number.isNaN(updated.getTime())) return <NoValue />;
  const yearOf = (date: Date | number) => intl.formatDate(date, { year: "numeric" });
  return (
    <Tooltip>
      <TooltipTrigger render={<time dateTime={job.updatedAt} />}>
        {showTime
          ? intl.formatTime(updated)
          : intl.formatDate(updated, {
              day: "numeric",
              month: "short",
              year: yearOf(updated) === yearOf(now) ? undefined : "numeric",
            })}
      </TooltipTrigger>
      <TooltipContent>
        {intl.formatDate(updated, { dateStyle: "medium", timeStyle: "short" })}
      </TooltipContent>
    </Tooltip>
  );
}

/** On a phone the facts are under the name, because the columns have no room. */
function JobFacts({
  columns,
  job,
  now,
  showProject,
  showTime,
}: {
  columns: readonly JobColumn[];
  job: TrackedJob;
  now: number;
  showProject: boolean;
  showTime: boolean;
}) {
  return (
    <Text tagName="div" size="xsmall" tone="subtle">
      <Row spacing="1.5u" spacingY="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
        <JobStatusBadge job={job} />
        {job.dueDate ? <JobDueDate job={job} now={now} /> : null}
        <LanguageList locales={job.locales} show="code" limit={3} />
        <JobNumberFacts job={job} columns={columns.map(({ id }) => id).filter(isJobNumberColumn)} />
        {showProject && job.projectName ? (
          <Text tagName="span" size="inherit" dir="auto" lang="">
            {job.projectName}
          </Text>
        ) : null}
        {job.assigneeNames.length > 0 ? <JobAssignees job={job} /> : null}
        <JobUpdated job={job} now={now} showTime={showTime} />
      </Row>
    </Text>
  );
}

function JobListRow({
  columns,
  isNew,
  job,
  now,
  menu,
  renderJobLink,
  selection,
  onSelect,
  showProject,
  showTime,
}: {
  columns: readonly JobColumn[];
  /** Just created: it flashes once. */
  isNew: boolean;
  job: TrackedJob;
  now: number;
  menu: RowMenuContent;
  renderJobLink: JobLinkRenderer;
  selection?: JobListSelection;
  /** With `shiftKey`, every job from the last one ticked takes the same state. */
  onSelect: (jobId: string, selected: boolean, shiftKey: boolean) => void;
  showProject: boolean;
  showTime: boolean;
}) {
  const intl = useIntl();
  const isSelected = selection?.isSelected(job.id) ?? false;
  const cells: Record<Exclude<JobColumnId, "name" | "actions">, ReactNode> = {
    status: <JobStatusBadge job={job} />,
    project: (
      <Tooltip>
        <TooltipTrigger
          render={
            <Row spacing="1u" alignY="center" width="auto" minWidth="0" constrainChildren={false} />
          }
        >
          <Box display="flex" flexSize="fixed">
            {job.source.mark}
          </Box>
          <Text tagName="span" size="small" lineClamp={1} minWidth="0" dir="auto" lang="">
            {job.projectName ?? intl.formatMessage(messages.workspaceFallback)}
          </Text>
          <VisuallyHidden>{job.source.name}</VisuallyHidden>
        </TooltipTrigger>
        <TooltipContent>{job.source.label}</TooltipContent>
      </Tooltip>
    ),
    assignees:
      job.assigneeNames.length > 0 || job.isAgent ? <JobAssignees job={job} /> : <NoValue />,
    languages: <LanguageList locales={job.locales} collapses empty={<NoValue />} />,
    words: <JobWords job={job} />,
    progress: <JobProgress job={job} />,
    comments: <JobOpenComments job={job} />,
    due: <JobDueDate job={job} now={now} />,
    updated: <JobUpdated job={job} now={now} showTime={showTime} />,
  };

  return (
    <RowMenu {...menu}>
      <TableRow selected={isSelected} flash={isNew}>
        {selection ? (
          <TableCell stackAtStart>
            <Checkbox
              checked={isSelected}
              disabled={selection.disabled}
              aria-label={intl.formatMessage(messages.selectJobAria, { name: job.name })}
              onCheckedChange={(checked, { shiftKey }) =>
                onSelect(job.id, checked === true, shiftKey)
              }
            />
          </TableCell>
        ) : null}
        {columns.map((column) =>
          column.id === "name" ? (
            <TableRowHeader key={column.id}>
              <Box data-column-content={column.id} minWidth="0">
                <JobRowName job={job} renderJobLink={renderJobLink} />
                <Box hideAbove="small" paddingTop="0.5u">
                  <JobFacts
                    columns={columns}
                    job={job}
                    now={now}
                    showProject={showProject}
                    showTime={showTime}
                  />
                </Box>
              </Box>
            </TableRowHeader>
          ) : column.id === "actions" ? (
            <TableCell key={column.id} align="end">
              <Row spacing="0.5u" alignX="end" alignY="center" constrainChildren={false}>
                {job.editorHref
                  ? renderJobLink({
                      href: job.editorHref,
                      kind: "row-content-editor",
                      children: intl.formatMessage(jobActionsMessages.openEditor),
                    })
                  : null}
                <RowMenuButton />
              </Row>
            </TableCell>
          ) : (
            <TableCell key={column.id} hideBelow="small">
              <Box data-column-content={column.id} minWidth="0">
                {cells[column.id]}
              </Box>
            </TableCell>
          ),
        )}
      </TableRow>
    </RowMenu>
  );
}

/**
 * The jobs by the day they last changed, or one list in the order of another column. People can
 * sort by the headings, and resize, move and hide the columns.
 */
export function JobList({
  emptyLabel,
  isLoading,
  jobs,
  newJobIds,
  now,
  renderJobLink,
  editing,
  selection,
  showProject,
  showNumbers = true,
  sort = null,
  onSortChange,
}: {
  emptyLabel: string;
  isLoading: boolean;
  jobs: TrackedJob[];
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  renderJobLink: JobLinkRenderer;
  /** What the menu of a job can change. */
  editing?: (jobId: string) => JobMenuEditing | null;
  selection?: JobListSelection;
  /** Say which project each job is in, for a list of several projects. */
  showProject: boolean;
  /** Off for the jobs of a TMS, whose words and comments we don't have. */
  showNumbers?: boolean;
  /** Null for the list's own order, newest first by day. */
  sort?: TableSort | null;
  /** Leave out for a list that can't be sorted. */
  onSortChange?: (sort: TableSort | null) => void;
}) {
  const intl = useIntl();
  const [collapsed, setCollapsed] = useState<Partial<Record<DateGroup, boolean>>>({});
  const clock = useListTime(now);
  const shownSort = sort ?? NEWEST_JOBS_FIRST;
  const isByDay = shownSort.columnId === NEWEST_JOBS_FIRST.columnId;
  const sorted = useMemo(() => sortJobs(jobs, sort, intl.locale), [jobs, sort, intl.locale]);
  const groups = useMemo(
    () =>
      isByDay ? groupJobsByDate(sorted, clock, intl.timeZone) : [{ date: null, jobs: sorted }],
    [sorted, isByDay, clock, intl.timeZone],
  );
  const select = useRangeSelection({
    // Jobs in a closed group are out of sight, so a range skips them.
    ids: groups.flatMap((group) =>
      group.date && collapsed[group.date] ? [] : group.jobs.map((job) => job.id),
    ),
    selectedCount: selection?.count ?? 0,
    onSelect: (jobIds, selected) => selection?.onSetMany(jobIds, selected),
  });
  const menuOf = useJobRowMenu({ renderJobLink, editing });
  const table = useJobListLayout();
  const controls = useTableColumnControls({
    columns: useJobListColumns({ showProject, showNumbers }),
    layout: table.layout,
    onLayoutChange: table.onLayoutChange,
    sort: shownSort,
    onSortChange: (next) => {
      const isUsual =
        next?.columnId === NEWEST_JOBS_FIRST.columnId &&
        next.descending === NEWEST_JOBS_FIRST.descending;
      onSortChange?.(isUsual ? null : next);
    },
  });
  const { shown } = controls;
  const widths = tableColumnWidths(shown, table.layout.widths, {
    hasCheckbox: selection !== undefined,
  });
  const span = shown.length + (selection ? 1 : 0);

  if (!isLoading && jobs.length === 0) {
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
    <TableRowSizeProvider value={table.rowSize}>
      <Box ref={controls.root}>
        <Table
          aria-label={intl.formatMessage(isLoading ? messages.loadingAria : jobTableMessages.label)}
          stackBelow="small"
          layout="fixed"
          density={table.rowSize === "compact" ? "one-line" : "two-lines"}
          minWidth={{ rem: widths.total }}
          stickyFirstColumn={selection ? "after-checkbox" : true}
          stickyOn="above-phones"
          stickyLastColumn
          frame="card"
          rowHover
          busy={isLoading}
        >
          <TableColumnWidths widths={widths} hasCheckbox={selection !== undefined} stacks />
          <TableHeader background="muted">
            <TableRow>
              {selection ? (
                <TableHead hideLabel>{intl.formatMessage(messages.selectColumn)}</TableHead>
              ) : null}
              {shown.map((column) =>
                column.actions ? (
                  <TableHead key={column.id} hideLabel>
                    {column.label}
                  </TableHead>
                ) : (
                  <TableColumnHead
                    key={column.id}
                    column={column}
                    controls={controls}
                    sortable={onSortChange !== undefined && isJobSortColumn(column.id)}
                  />
                ),
              )}
            </TableRow>
          </TableHeader>
          {isLoading ? (
            <TableBody>
              <TableLoadingRows columns={span} rows={5} />
            </TableBody>
          ) : (
            groups.map((group) => {
              const { date } = group;
              const rows = group.jobs.map((job) => (
                <JobListRow
                  key={job.id}
                  columns={shown}
                  isNew={newJobIds?.has(job.id) ?? false}
                  job={job}
                  now={clock}
                  menu={menuOf(job)}
                  renderJobLink={renderJobLink}
                  selection={selection}
                  onSelect={select}
                  showProject={showProject}
                  showTime={date === "today" || date === "yesterday"}
                />
              ));
              if (date === null) return <TableBody key="sorted">{rows}</TableBody>;
              const isCollapsed = collapsed[date] ?? false;
              const label = intl.formatMessage(messages[date]);
              const selectedCount = group.jobs.filter((job) =>
                selection?.isSelected(job.id),
              ).length;
              const isAllSelected = selectedCount === group.jobs.length;
              return (
                <TableBody key={date}>
                  <TableGroupRow
                    colSpan={span}
                    count={intl.formatNumber(group.jobs.length)}
                    collapsed={isCollapsed}
                    onToggle={() =>
                      setCollapsed((current) => ({ ...current, [date]: !isCollapsed }))
                    }
                    leading={
                      selection ? (
                        <Checkbox
                          checked={
                            selectedCount === 0 ? false : isAllSelected ? true : "indeterminate"
                          }
                          disabled={selection.disabled}
                          aria-label={intl.formatMessage(messages.selectGroupAria, { date: label })}
                          onCheckedChange={() =>
                            selection.onSetMany(
                              group.jobs.map((job) => job.id),
                              !isAllSelected,
                            )
                          }
                        />
                      ) : null
                    }
                  >
                    {label}
                  </TableGroupRow>
                  {isCollapsed ? null : rows}
                </TableBody>
              );
            })
          )}
        </Table>
        <VisuallyHidden aria-live="polite">{controls.announcement}</VisuallyHidden>
      </Box>
    </TableRowSizeProvider>
  );
}
