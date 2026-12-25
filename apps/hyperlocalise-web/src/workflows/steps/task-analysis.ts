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
import type {
  ReportStep,
  TaskAnalysisStatus,
} from "@/packages/reports/measuring-work/report-units";
import type { TaskLanguageAnalysisInput } from "@/lib/reporting/task-analysis";

/**
 * Reads the task's strings and scores them against the project's memory for one language. A
 * failure fails the step, so the workflow runtime retries it; running again records nothing
 * twice. Its own step per language, so a retry keeps the languages already recorded and each
 * language has the step's whole time.
 */
export async function analyseTaskLanguageStep(input: TaskLanguageAnalysisInput) {
  "use step";
  const { analyseTaskLanguage } = await import("@/lib/reporting/task-analysis");
  return analyseTaskLanguage(input);
}

/** Records how the task's analysis ended, for its Report tab. */
export async function setTaskAnalysisStatusStep(input: {
  organizationId: string;
  jobId: string;
  step: ReportStep;
  status: TaskAnalysisStatus;
  incomplete?: boolean;
  strings?: number | null;
  error?: string | null;
}) {
  "use step";
  const { setTaskAnalysisStatus } = await import("@/lib/reporting/task-analysis-status");
  await setTaskAnalysisStatus(input);
}
