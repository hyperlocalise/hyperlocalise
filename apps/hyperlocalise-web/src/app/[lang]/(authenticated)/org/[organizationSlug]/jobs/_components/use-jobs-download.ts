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
import { useState } from "react";
import { useIntl } from "react-intl";

import type { FieldTableSource } from "@/components/custom-fields/use-field-table";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { visibleColumns, type TableSort } from "@/components/ui/table-column-layout";
import {
  spreadsheetBlob,
  type SpreadsheetCell,
  type SpreadsheetFormat,
} from "@/lib/spreadsheet/spreadsheet-file";
import { calendarDay, displayTimeZone } from "@/lib/time-zone/calendar-day";
import { NO_CUSTOM_FIELD_VALUES } from "@/packages/custom-fields/defining-fields/custom-field";
import { groupByField, sortByField } from "@/packages/custom-fields/listing-by-fields/field-list";
import { fieldTableColumns } from "@/packages/custom-fields/listing-by-fields/field-table-columns";
import { useJobListColumns, useJobListLayout } from "@/packages/jobs/tracking-jobs/job-list";
import { isJobNumberColumn } from "@/packages/jobs/tracking-jobs/job-number-columns";
import { sortJobs } from "@/packages/jobs/tracking-jobs/job-sort";
import {
  jobSpreadsheetCell,
  type JobSpreadsheetColumn,
} from "@/packages/jobs/tracking-jobs/job-spreadsheet";
import { useJobTableColumns } from "@/packages/jobs/tracking-jobs/job-table";
import type { JobsDownload } from "@/packages/jobs/tracking-jobs/jobs-download";
import type { TrackedJob } from "@/packages/jobs/tracking-jobs/tracked-job";
import { saveReportFile } from "@/packages/reports/showing-figures/save-report-file";

import { jobsPageViewMessages as messages } from "./jobs-page-view.messages";
import { MAX_DOWNLOADED_JOBS, type NativeJobsReader } from "./read-every-job";
import type { TrackJobs } from "./use-tracked-jobs";

/**
 * The jobs that a list shows as a file: every one that matches, with the columns, the order and the
 * groups on screen, and a link to each job.
 */
export function useJobsDownload({
  readJobs,
  readNumbers,
  trackJobs,
  showProject,
  fromTms,
  sort,
  fields,
}: {
  /** Every job that matches the search and the filters. */
  readJobs: NativeJobsReader["readJobs"];
  readNumbers: NativeJobsReader["readNumbers"];
  trackJobs: TrackJobs;
  showProject: boolean;
  fromTms: boolean;
  /** What the list is sorted by. */
  sort: TableSort | null;
  /** The table of jobs with their fields, when that is what shows. */
  fields: FieldTableSource | undefined;
}): JobsDownload {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [readCount, setReadCount] = useState<number | null>(null);
  const listColumns = useJobListColumns({ showProject, showNumbers: !fromTms });
  const { layout } = useJobListLayout();
  const tableColumns = useJobTableColumns({ showProject });

  const shownColumns = (): JobSpreadsheetColumn[] => {
    const shown = visibleColumns(listColumns, layout).filter(({ actions }) => !actions);
    if (!fields) return shown;
    return [
      ...shown.filter(({ primary }) => primary),
      ...visibleColumns(fieldTableColumns(tableColumns, fields.fields), fields.table.layout).map(
        ({ id, label, name, field }) => ({
          id,
          label: name ?? (typeof label === "string" ? label : id),
          field,
        }),
      ),
    ];
  };

  const inShownOrder = (jobs: readonly TrackedJob[]): readonly TrackedJob[] => {
    if (!fields) return sortJobs(jobs, sort, intl.locale);
    const { sort: tableSort, groupFieldId } = fields.view;
    const columnSort = tableSort && {
      columnId: tableSort.fieldId,
      descending: tableSort.descending,
    };
    const isFieldSort = fields.fields.some(({ id }) => id === tableSort?.fieldId);
    const rows = sortJobs(jobs, isFieldSort ? null : columnSort, intl.locale).map((job) => ({
      job,
      values: job.fieldValues ?? NO_CUSTOM_FIELD_VALUES,
    }));
    const sorted = sortByField(rows, fields.fields, tableSort, intl);
    const group = fields.fields.find(({ id }) => id === groupFieldId);
    const grouped = group ? groupByField(sorted, group).flatMap((option) => option.rows) : sorted;
    return grouped.map(({ job }) => job);
  };

  const download = async (format: SpreadsheetFormat) => {
    const { jobs, isTooMany } = await readJobs(setReadCount);
    if (isTooMany) {
      failure.show(
        intl.formatMessage(messages.tooManyToDownload, { count: MAX_DOWNLOADED_JOBS }),
        intl.formatMessage(messages.tooManyToDownloadHint),
      );
      return;
    }
    const columns = shownColumns();
    const numbersOf = columns.some(({ id }) => isJobNumberColumn(id))
      ? await readNumbers(jobs.map(({ id }) => id))
      : undefined;
    const rows = inShownOrder(trackJobs(jobs, numbersOf)).map((job): SpreadsheetCell[] => [
      ...columns.map((column) => jobSpreadsheetCell(column, job, intl)),
      job.detailHref && {
        type: "link",
        href: new URL(job.detailHref, window.location.origin).href,
      },
    ]);
    const table = {
      name: intl.formatMessage(messages.jobsSheet),
      headings: [...columns.map(({ label }) => label), intl.formatMessage(messages.jobLinkHeading)],
      rows,
    };
    const today = calendarDay(new Date(), displayTimeZone(intl));
    saveReportFile({
      blob: await spreadsheetBlob(table, format),
      filename: `jobs-${today}.${format}`,
    });
  };

  return {
    readCount,
    notice: failure.notice,
    onDownload: (format) => {
      failure.clear();
      setReadCount(0);
      download(format)
        .catch((error: unknown) => failure.show(intl.formatMessage(messages.downloadFailed), error))
        .finally(() => setReadCount(null));
    },
  };
}
