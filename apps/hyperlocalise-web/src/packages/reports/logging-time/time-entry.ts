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
import type { ReportStep } from "@/packages/reports/measuring-work/report-units";

/** Time a person logged on a task; the day is `YYYY-MM-DD`, with or without a time after it. */
export type TimeEntry = {
  id: string;
  workDate: string;
  minutes: number;
  note: string | null;
};

/** What Log time saves. */
export type TimeEntryDraft = {
  jobId: string;
  step: ReportStep;
  targetLocale: string;
  workDate: string;
  minutes: number;
  note?: string;
};

/** What editing a time entry saves; an empty note clears it. */
export type TimeEntryChange = { id: string; workDate: string; minutes: number; note: string };
