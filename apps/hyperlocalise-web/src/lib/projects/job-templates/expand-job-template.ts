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
import { err, ok, type Result } from "@/lib/primitives/result/results";
import type { DifferentReviewer } from "@/lib/projects/jobs/different-reviewer";

import {
  JOB_TEMPLATE_STEP_ORDER_ERROR_CODE,
  jobTemplateStepOrderError,
  MAX_JOB_TEMPLATE_APPLY_JOBS,
  type JobTemplateHead,
  type JobTemplateResolvedAssignment,
  type JobTemplateStep,
  type JobTemplateStepKind,
} from "./job-template-types";

const HOUR_MS = 60 * 60 * 1000;

/** The task step (`VisualTaskStep`) each template step makes. */
const TASK_STEP_FOR_TEMPLATE_STEP: Record<JobTemplateStepKind, ExpandedJobTemplateStep["step"]> = {
  translate: "translate",
  post_edit: "edit",
  proofread: "proofread",
};

export type ExpandJobTemplateInput = {
  template: { id: string; revision: number; head: JobTemplateHead; steps: JobTemplateStep[] };
  sourceFileIds: string[];
  targetLocales: string[];
  /** A job every chain comes after. */
  after?: string;
  /** Due date of each chain's last step. */
  dueAt?: Date;
  /** Per step id: who does it this time. */
  overrides?: Record<string, { assignment: JobTemplateResolvedAssignment }>;
  now: Date;
  newChainId: () => string;
};

/** One task to make, with everything but the job it comes after. */
export type ExpandedJobTemplateStep = {
  stepId: string;
  step: "translate" | "edit" | "proofread";
  titlePrefix?: string;
  assignment: JobTemplateResolvedAssignment;
  dueAt?: Date;
  differentReviewer: DifferentReviewer;
  claimWithinHours?: number;
  metadata: Record<string, string>;
};

export type ExpandedJobTemplateChain = {
  chainId: string;
  sourceFileId: string;
  targetLocale: string;
  steps: ExpandedJobTemplateStep[];
};

export type ExpandedJobTemplate = {
  /** One AI translation job per file comes first, and each of its chains comes after it. */
  aiHead: boolean;
  chains: ExpandedJobTemplateChain[];
  jobCount: number;
};

export type ExpandJobTemplateError = {
  code:
    | "job_template_assignment_required"
    | "job_template_unknown_step"
    | "job_template_too_many_jobs"
    | "job_template_same_assignee"
    | "job_template_after_with_ai_head"
    | "job_template_after_with_translate_step"
    | typeof JOB_TEMPLATE_STEP_ORDER_ERROR_CODE
    | "job_template_no_target_locales";
  message: string;
  details?: Record<string, unknown>;
};

/**
 * Works out the tasks applying a template makes, without reading or writing anything: one chain
 * per file and language, each step after the one before it. Refuses an apply that leaves a step
 * without anyone to do it, would make more than `MAX_JOB_TEMPLATE_APPLY_JOBS` jobs, or names the
 * same person for two steps the second of which rules them out.
 */
export function expandJobTemplate(
  input: ExpandJobTemplateInput,
): Result<ExpandedJobTemplate, ExpandJobTemplateError> {
  const { template } = input;
  const aiHead = template.head === "ai_translate";
  if (aiHead && input.after) {
    return err({
      code: "job_template_after_with_ai_head",
      message: "A template that starts with AI translation cannot come after another job.",
    });
  }
  // A template saved before the rule, or edited outside the app, is checked again here.
  const orderError = jobTemplateStepOrderError(template.head, template.steps);
  if (orderError) {
    return err({ code: JOB_TEMPLATE_STEP_ORDER_ERROR_CODE, message: orderError });
  }
  if (input.after && template.steps[0]?.step === "translate") {
    return err({
      code: "job_template_after_with_translate_step",
      message: "A template that starts with a translate step cannot come after another job.",
    });
  }
  if (input.targetLocales.length === 0) {
    return err({
      code: "job_template_no_target_locales",
      message: "Choose at least one target language.",
    });
  }

  const stepIds = new Set(template.steps.map((step) => step.id));
  for (const stepId of Object.keys(input.overrides ?? {})) {
    if (!stepIds.has(stepId)) {
      return err({
        code: "job_template_unknown_step",
        message: `The template has no step "${stepId}".`,
        details: { stepId },
      });
    }
  }

  const assignments: JobTemplateResolvedAssignment[] = [];
  for (const step of template.steps) {
    const assignment = input.overrides?.[step.id]?.assignment ?? step.assignment;
    if (assignment.mode === "at_apply") {
      return err({
        code: "job_template_assignment_required",
        message: `Say who does the step "${step.id}".`,
        details: { stepId: step.id },
      });
    }
    assignments.push(assignment);
  }

  const differentReviewers = template.steps.map((step, index) =>
    // The first step comes after the AI job, the job given, or nothing: only the job given has an
    // owner, and that is checked when the task is made.
    index === 0 && !input.after ? "none" : (step.differentReviewer ?? "none"),
  );
  for (let index = 1; index < template.steps.length; index += 1) {
    const assignment = assignments[index];
    if (assignment.mode !== "direct") continue;
    const mode = differentReviewers[index];
    const earlier =
      mode === "previous"
        ? [assignments[index - 1]]
        : mode === "all_earlier"
          ? assignments.slice(0, index)
          : [];
    const clash = earlier.find(
      (other) => other.mode === "direct" && other.workosUserId === assignment.workosUserId,
    );
    if (clash) {
      return err({
        code: "job_template_same_assignee",
        message: `The step "${template.steps[index].id}" may not go to whoever did an earlier step. Choose someone else.`,
        details: { stepId: template.steps[index].id },
      });
    }
  }

  const chainCount = input.sourceFileIds.length * input.targetLocales.length;
  const jobCount = chainCount * template.steps.length + (aiHead ? input.sourceFileIds.length : 0);
  if (jobCount > MAX_JOB_TEMPLATE_APPLY_JOBS) {
    return err({
      code: "job_template_too_many_jobs",
      message: `This would make ${jobCount} jobs; one apply makes at most ${MAX_JOB_TEMPLATE_APPLY_JOBS}. Choose fewer files or languages.`,
      details: { jobCount, limit: MAX_JOB_TEMPLATE_APPLY_JOBS },
    });
  }

  const lastIndex = template.steps.length - 1;
  const chains: ExpandedJobTemplateChain[] = [];
  for (const sourceFileId of input.sourceFileIds) {
    for (const targetLocale of input.targetLocales) {
      const chainId = input.newChainId();
      chains.push({
        chainId,
        sourceFileId,
        targetLocale,
        steps: template.steps.map((step, index) => {
          const dueAt =
            index === lastIndex && input.dueAt
              ? input.dueAt
              : step.dueInHours
                ? new Date(input.now.getTime() + step.dueInHours * HOUR_MS)
                : undefined;
          return {
            stepId: step.id,
            step: TASK_STEP_FOR_TEMPLATE_STEP[step.step],
            ...(step.title ? { titlePrefix: step.title } : {}),
            assignment: assignments[index],
            ...(dueAt ? { dueAt } : {}),
            differentReviewer: differentReviewers[index],
            ...(step.claimWithinHours ? { claimWithinHours: step.claimWithinHours } : {}),
            metadata: {
              jobTemplateId: template.id,
              jobTemplateRevision: String(template.revision),
              jobTemplateStepId: step.id,
              jobChainId: chainId,
            },
          };
        }),
      });
    }
  }
  return ok({ aiHead, chains, jobCount });
}
