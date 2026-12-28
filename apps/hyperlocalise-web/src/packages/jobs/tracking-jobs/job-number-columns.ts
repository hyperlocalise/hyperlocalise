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
import { isColumnShown, type TableColumnLayout } from "@/components/ui/table-column-layout";

/** The columns with a job's `numbers`. They are off until somebody turns them on. */
export const JOB_NUMBER_COLUMNS = ["words", "progress", "comments"] as const;

export type JobNumberColumn = (typeof JOB_NUMBER_COLUMNS)[number];

export const isJobNumberColumn = (id: string): id is JobNumberColumn =>
  JOB_NUMBER_COLUMNS.some((column) => column === id);

/** Whether the list shows any of them, so that nobody waits for numbers they don't see. */
export const showsJobNumbers = (layout: TableColumnLayout) =>
  JOB_NUMBER_COLUMNS.some((id) => isColumnShown({ id, optional: true }, layout));
