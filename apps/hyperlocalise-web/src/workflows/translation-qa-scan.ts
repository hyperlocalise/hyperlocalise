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
import { getWorkflowMetadata } from "workflow";

import { driveTranslationQaScan } from "@/lib/qa/qa-scan-driver";
import type { TranslationQaScanEventData } from "@/lib/workflow/types";

import {
  carryTranslationQaReviewStep,
  estimateTranslationQaQualityStep,
  loadTranslationQaScanProgressStep,
  markTranslationQaScanIncompleteStep,
  notifyTranslationQaScanPublishedStep,
  publishTranslationQaRunStep,
  scanTranslationQaPageStep,
  scoreTranslationQaRunStep,
  summarizeTranslationQaEstimatesStep,
} from "./steps/translation-qa-scan";

/**
 * Runs one QA scan. `driveTranslationQaScan` holds the rules: the rule checks are the result,
 * the extras degrade to flags, and a step that keeps failing pauses the scan for the recovery
 * sweep to resume instead of failing it. This workflow started fresh or resumed; it continues
 * from the run's saved progress either way.
 */
export async function translationQaScanWorkflow(event: TranslationQaScanEventData) {
  "use workflow";

  const { workflowRunId } = getWorkflowMetadata();
  const scan = {
    runId: event.runId,
    organizationId: event.organizationId,
    projectId: event.projectId,
    leaseId: event.leaseId,
  };
  const outcome = await driveTranslationQaScan({
    loadProgress: () => loadTranslationQaScanProgressStep(scan),
    scanPage: (cursor) => scanTranslationQaPageStep({ ...scan, ...cursor }),
    estimatePage: (cursor) => estimateTranslationQaQualityStep({ ...scan, ...cursor }),
    markIncomplete: (update) => markTranslationQaScanIncompleteStep({ ...scan, ...update }),
    carry: () => carryTranslationQaReviewStep(scan),
    score: () => scoreTranslationQaRunStep(scan),
    summarizeEstimates: () => summarizeTranslationQaEstimatesStep(scan),
    publish: () => publishTranslationQaRunStep(scan),
    notify: () => notifyTranslationQaScanPublishedStep(scan),
  });
  return { ...outcome, workflowRunId };
}
