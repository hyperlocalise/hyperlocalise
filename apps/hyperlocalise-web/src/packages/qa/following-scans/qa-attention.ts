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
import type { WorkspaceQaReportRow } from "./qa-report";

/** What the latest scans say that someone has to look at. */
export type QaAttention = {
  errors: number;
  projectsWithErrors: number;
  failedScans: number;
};

function latestCompletedErrorCount(row: WorkspaceQaReportRow): number {
  if (row.report?.status === "succeeded") return row.report.errorCount;
  return row.previousSuccessful?.errorCount ?? 0;
}

/** Errors come from each project's latest successful scan, even if a later scan is running or failed. */
export function summarizeQaAttention(
  rows: WorkspaceQaReportRow[] | undefined,
  projectId?: string,
): QaAttention {
  const attention: QaAttention = { errors: 0, projectsWithErrors: 0, failedScans: 0 };
  for (const row of rows ?? []) {
    if (projectId && row.projectId !== projectId) continue;
    if (row.report?.status === "failed") attention.failedScans += 1;
    const errors = latestCompletedErrorCount(row);
    if (errors > 0) {
      attention.errors += errors;
      attention.projectsWithErrors += 1;
    }
  }
  return attention;
}
