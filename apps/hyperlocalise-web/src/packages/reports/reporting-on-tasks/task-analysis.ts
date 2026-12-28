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

import type { TaskAnalysisState } from "./task-figures";

/**
 * What a step with no rows in the report means: its strings are being counted (the analysis is
 * pending, or done and recorded but not yet in the summary), the count failed, or there is
 * nothing. "shown" when the step has rows.
 */
export function analysisOutcome(
  words: { rows: { step: string }[] },
  step: ReportStep,
  state: Pick<TaskAnalysisState, "status" | "strings"> | undefined,
): "shown" | "counting" | "failed" | "nothing" {
  if (words.rows.some((row) => row.step === step)) return "shown";
  if (!state) return "nothing";
  if (state.status === "pending") return "counting";
  if (state.status === "failed") return "failed";
  return (state.strings ?? 0) > 0 ? "counting" : "nothing";
}
