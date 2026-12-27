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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import {
  FieldTable,
  type FieldTableColumn,
} from "@/packages/custom-fields/listing-by-fields/field-table";
import type {
  FieldTableData,
  FieldTableRow,
} from "@/packages/custom-fields/listing-by-fields/field-table-view";
import { NO_CUSTOM_FIELD_VALUES } from "@/packages/custom-fields/defining-fields/custom-field";

import { JobDueDate } from "./describing-jobs/job-due-date";
import { JobTitle } from "./describing-jobs/job-title";
import type { JobListSelection } from "./job-list";
import { jobListMessages } from "./job-list.messages";
import { isJobStatus, JOB_STATUS_KINDS } from "./job-status";
import { jobTableMessages as messages } from "./job-table.messages";
import type { JobLinkRenderer, TrackedJob } from "./tracked-job";

type JobTableRow = FieldTableRow & { job: TrackedJob };

/** Jobs with a column for each of the workspace's own fields, in the order they come in. */
export function JobTable({
  jobs,
  fields,
  newJobIds,
  now,
  isLoading,
  emptyLabel,
  showProject,
  selection,
  renderJobLink,
}: {
  jobs: readonly TrackedJob[];
  /** The fields, and what the app does with them. */
  fields: FieldTableData;
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  isLoading: boolean;
  /** Said when no job matches the search and the filters. */
  emptyLabel: string;
  showProject: boolean;
  selection?: JobListSelection;
  renderJobLink: JobLinkRenderer;
}) {
  const intl = useIntl();
  const project: FieldTableColumn<JobTableRow> = {
    id: "project",
    heading: <FormattedMessage {...messages.project} />,
    width: "medium",
    render: ({ job }) => (
      <Text size="small" lineClamp={1} dir="auto" lang="">
        {job.projectName ?? intl.formatMessage(jobListMessages.workspaceFallback)}
      </Text>
    ),
  };
  const columns: FieldTableColumn<JobTableRow>[] = [
    {
      id: "status",
      heading: <FormattedMessage {...messages.status} />,
      width: "medium",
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
      heading: <FormattedMessage {...messages.languages} />,
      width: "medium",
      render: ({ job }) => <LanguageList locales={job.locales} show="code" limit={2} />,
    },
    {
      id: "due",
      heading: <FormattedMessage {...messages.due} />,
      width: "medium",
      render: ({ job }) => <JobDueDate job={job} now={now} />,
    },
  ];
  const renderName = ({ job }: JobTableRow): ReactNode =>
    job.detailHref ? (
      renderJobLink({
        href: job.detailHref,
        kind: "title",
        children: <JobTitle job={job} showLanguages={false} />,
      })
    ) : (
      <Box minWidth="0">
        <JobTitle job={job} showLanguages={false} />
      </Box>
    );

  return (
    <FieldTable
      label={intl.formatMessage(messages.label)}
      nameHeading={<FormattedMessage {...messages.job} />}
      rows={jobs.map((job) => ({
        id: job.id,
        name: job.name,
        values: job.fieldValues ?? NO_CUSTOM_FIELD_VALUES,
        editable: job.canEditFields ?? false,
        job,
      }))}
      columns={columns}
      data={fields}
      renderName={renderName}
      selection={selection}
      highlightedIds={newJobIds}
      isLoading={isLoading}
      emptyLabel={emptyLabel}
    />
  );
}
