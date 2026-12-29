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
import { LANGUAGES_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { LanguageList } from "@/components/ui/language";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { FieldTable } from "@/packages/custom-fields/listing-by-fields/field-table";
import type { FieldTableColumn } from "@/packages/custom-fields/listing-by-fields/field-table-columns";
import type {
  FieldTableData,
  FieldTableRow,
} from "@/packages/custom-fields/listing-by-fields/field-table-view";
import { NO_CUSTOM_FIELD_VALUES } from "@/packages/custom-fields/defining-fields/custom-field";

import { JobDueDate } from "./describing-jobs/job-due-date";
import { JobOpenComments, JobProgress, JobWords } from "./describing-jobs/job-numbers";
import { JobRowName } from "./describing-jobs/job-row-name";
import type { JobListSelection } from "./job-list";
import { jobListMessages } from "./job-list.messages";
import { useJobRowMenu, type JobMenuEditing } from "./job-row-menu";
import { sortJobs } from "./job-sort";
import { isJobStatus, JOB_STATUS_KINDS } from "./job-status";
import { jobTableMessages as messages } from "./job-table.messages";
import type { JobLinkRenderer, TrackedJob } from "./tracked-job";

type JobTableRow = FieldTableRow & { job: TrackedJob };

/** The columns that are not fields, for the table and for the menu above it. */
export function useJobTableColumns({
  showProject,
  now,
}: {
  showProject: boolean;
  now?: number;
}): FieldTableColumn<JobTableRow>[] {
  const intl = useIntl();
  const project: FieldTableColumn<JobTableRow> = {
    id: "project",
    label: intl.formatMessage(messages.project),
    width: "medium",
    minRem: 6,
    sortable: true,
    render: ({ job }) => (
      <Text size="small" lineClamp={1} dir="auto" lang="">
        {job.projectName ?? intl.formatMessage(jobListMessages.workspaceFallback)}
      </Text>
    ),
  };
  return [
    {
      id: "status",
      kind: "status",
      label: intl.formatMessage(messages.status),
      width: "medium",
      minRem: 9.5,
      sortable: true,
      render: ({ job }) => (
        <StatusBadge
          status={isJobStatus(job.status) ? JOB_STATUS_KINDS[job.status] : "queued"}
          maxWidth="full"
        >
          {job.statusLabel ?? intl.formatMessage(jobListMessages.otherGroup)}
        </StatusBadge>
      ),
    },
    ...(showProject ? [project] : []),
    {
      id: "languages",
      label: intl.formatMessage(messages.languages),
      ...LANGUAGES_COLUMN_SIZE,
      render: ({ job }) => <LanguageList locales={job.locales} collapses empty={<NoValue />} />,
    },
    {
      id: "words",
      kind: "number",
      optional: true,
      label: intl.formatMessage(messages.words),
      width: "narrow",
      render: ({ job }) => <JobWords job={job} />,
    },
    {
      id: "progress",
      kind: "number",
      optional: true,
      label: intl.formatMessage(messages.progress),
      width: "narrow",
      render: ({ job }) => <JobProgress job={job} />,
    },
    {
      id: "comments",
      kind: "number",
      optional: true,
      label: intl.formatMessage(messages.openComments),
      width: "compact",
      minRem: 7.75,
      render: ({ job }) => <JobOpenComments job={job} />,
    },
    {
      id: "due",
      kind: "date",
      label: intl.formatMessage(messages.due),
      width: "compact",
      sortable: true,
      render: ({ job }) => <JobDueDate job={job} now={now} />,
    },
  ];
}

/**
 * Jobs with a column for each of the workspace's own fields, the newest first until people sort them.
 * Jobs sorted by a field are shown in the order they come in, because the service sorts those.
 */
export function JobTable({
  jobs,
  fields,
  newJobIds,
  now,
  isLoading,
  emptyLabel,
  showProject,
  selection,
  editing,
  renderJobLink,
  limit,
}: {
  jobs: readonly TrackedJob[];
  /** The fields, and what the app does with them. */
  fields: FieldTableData;
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  isLoading: boolean;
  /** Said when no job matches the search and the filters. */
  /** Stands in for the jobs when a search or filters leave none. */
  emptyLabel: ReactNode;
  showProject: boolean;
  selection?: JobListSelection;
  /** What the menu of a job can change. */
  editing?: (jobId: string) => JobMenuEditing | null;
  renderJobLink: JobLinkRenderer;
  /** Shows this many jobs. */
  limit?: number;
}) {
  const intl = useIntl();
  const columns = useJobTableColumns({ showProject, now });
  const menuOf = useJobRowMenu({ renderJobLink, editing });
  const { sort } = fields.view;
  const sorted = sortJobs(
    jobs,
    sort && { columnId: sort.fieldId, descending: sort.descending },
    intl.locale,
  );
  return (
    <FieldTable
      label={intl.formatMessage(messages.label)}
      nameLabel={intl.formatMessage(messages.job)}
      nameSortable
      rows={sorted.slice(0, limit).map((job) => ({
        id: job.id,
        name: job.name,
        values: job.fieldValues ?? NO_CUSTOM_FIELD_VALUES,
        editable: job.canEditFields ?? false,
        job,
      }))}
      columns={columns}
      data={fields}
      renderName={({ job }) => <JobRowName job={job} renderJobLink={renderJobLink} />}
      rowMenu={({ job }) => menuOf(job)}
      selection={selection}
      highlightedIds={newJobIds}
      isLoading={isLoading}
      emptyLabel={emptyLabel}
    />
  );
}
