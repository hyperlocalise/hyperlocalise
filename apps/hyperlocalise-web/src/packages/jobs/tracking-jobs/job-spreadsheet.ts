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
import type { IntlShape } from "react-intl";

import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type { SpreadsheetCell } from "@/lib/spreadsheet/spreadsheet-file";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";
import {
  isEmptyValue,
  type CustomField,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { fieldText } from "@/packages/custom-fields/filling-in-fields/field-text";

import { jobAssigneesMessages } from "./describing-jobs/job-assignees.messages";
import { jobListMessages } from "./job-list.messages";
import type { TrackedJob } from "./tracked-job";

/** A column that the list or the table shows, with the heading it has there. */
export type JobSpreadsheetColumn = { id: string; label: string; field?: CustomField };

function fieldCell(field: CustomField, job: TrackedJob, intl: IntlShape): SpreadsheetCell {
  const value = job.fieldValues?.[field.id];
  if (isEmptyValue(value)) return null;
  switch (field.type) {
    case "number":
      return Number(value);
    case "date":
      return { type: "day", value: String(value) };
    case "url":
      return { type: "link", href: String(value) };
    default:
      return fieldText(field, value, intl);
  }
}

function numberCell(columnId: "words" | "progress" | "comments", job: TrackedJob): SpreadsheetCell {
  const { numbers } = job;
  if (!numbers || typeof numbers === "string") return null;
  if (columnId === "words") return numbers.words;
  if (columnId === "comments") return numbers.openComments;
  if (numbers.strings === 0) return null;
  return { type: "percent", value: numbers.translatedStrings / numbers.strings };
}

/** What a column says about a job, for a file: whole, where the list has to be short. */
export function jobSpreadsheetCell(
  { id, field }: JobSpreadsheetColumn,
  job: TrackedJob,
  intl: IntlShape,
): SpreadsheetCell {
  if (field) return fieldCell(field, job, intl);
  const timeZone = displayTimeZone(intl);
  switch (id) {
    case "name":
      return job.name;
    case "status":
      return job.statusLabel ?? intl.formatMessage(jobListMessages.otherGroup);
    case "project":
      return job.projectName ?? intl.formatMessage(jobListMessages.workspaceFallback);
    case "assignees":
      if (job.assigneeNames.length > 0) return intl.formatList(job.assigneeNames, { type: "unit" });
      return job.isAgent ? intl.formatMessage(jobAssigneesMessages.assigneeAgent) : null;
    case "languages":
      if (job.locales.length === 0) return null;
      return intl.formatList(
        job.locales.map((locale) => formatLocaleDisplayName(intl, locale)),
        { type: "unit" },
      );
    case "words":
    case "progress":
    case "comments":
      return numberCell(id, job);
    case "due":
      return job.dueDate && { type: "time", value: job.dueDate, timeZone };
    case "updated":
      return { type: "time", value: job.updatedAt, timeZone };
    default:
      return null;
  }
}
