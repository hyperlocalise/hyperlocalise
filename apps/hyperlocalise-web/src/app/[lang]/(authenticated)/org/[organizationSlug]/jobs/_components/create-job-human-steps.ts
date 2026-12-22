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
import {
  emptyAssignmentDraft,
  resolvedAssignmentFromDraft,
  type JobTemplateAssignmentDraft,
  type JobTemplateAssignmentDraftError,
} from "@/lib/projects/job-templates/job-template-assignment-draft";
import type {
  JobTemplateApplyBody,
  JobTemplateRecord,
  JobTemplateResolvedAssignment,
  JobTemplateStep,
} from "@/lib/projects/job-templates/job-template-types";

/** What the create-job dialog needs of a job template. */
export type CreateJobHumanStepsTemplate = Pick<
  JobTemplateRecord,
  "id" | "name" | "revision" | "head" | "steps"
>;

/**
 * How the dialog submits with human steps:
 *
 * - `none`: no template; the dialog's jobs only, as before;
 * - `apply_only`: the template starts with AI translation, so applying it makes the AI job
 *   per file as well, or with a person's translate step, which can come after nothing; either
 *   way the dialog makes no job of its own;
 * - `create_then_apply`: the dialog makes its job per file as before, then applies the template
 *   to that file with `after` set to the job, so the first human step waits for it.
 */
export type CreateJobHumanStepsMode = "none" | "apply_only" | "create_then_apply";

export function humanStepsMode(
  template: CreateJobHumanStepsTemplate | null,
): CreateJobHumanStepsMode {
  if (!template) return "none";
  return template.head === "ai_translate" || startsWithTranslateStep(template)
    ? "apply_only"
    : "create_then_apply";
}

/** Whether a person translates first: the template's chains start with a translate task. */
export function startsWithTranslateStep(template: CreateJobHumanStepsTemplate): boolean {
  return template.steps[0]?.step === "translate";
}

/**
 * Templates work on whole files of a native project: each chain is one file and language. Key
 * jobs (only untranslated or unapproved strings) and TMS projects can't take them.
 */
export function humanStepsAvailable(input: {
  isProviderProject: boolean;
  scope: "all" | "untranslated" | "unapproved";
}): boolean {
  return !input.isProviderProject && input.scope === "all";
}

/** The steps whose assignment is chosen when applying. */
export function atApplySteps(template: CreateJobHumanStepsTemplate | null): JobTemplateStep[] {
  return template?.steps.filter((step) => step.assignment.mode === "at_apply") ?? [];
}

/** A fresh draft per `at_apply` step: nobody yet, which a manager can hand out later. */
export function initialAtApplyDrafts(
  template: CreateJobHumanStepsTemplate | null,
): Record<string, JobTemplateAssignmentDraft> {
  return Object.fromEntries(
    atApplySteps(template).map((step) => [step.id, emptyAssignmentDraft("unassigned")]),
  );
}

export type StepOverridesResult =
  | { ok: true; steps: Record<string, { assignment: JobTemplateResolvedAssignment }> }
  | { ok: false; errors: Record<string, JobTemplateAssignmentDraftError> };

/** The apply body's `steps`: the assignment chosen for every `at_apply` step. */
export function stepOverrides(
  template: CreateJobHumanStepsTemplate,
  drafts: Record<string, JobTemplateAssignmentDraft>,
): StepOverridesResult {
  const steps: Record<string, { assignment: JobTemplateResolvedAssignment }> = {};
  const errors: Record<string, JobTemplateAssignmentDraftError> = {};
  for (const step of atApplySteps(template)) {
    const result = resolvedAssignmentFromDraft(
      drafts[step.id] ?? emptyAssignmentDraft("unassigned"),
    );
    if (result.ok) steps[step.id] = { assignment: result.assignment };
    else errors[step.id] = result.error;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, steps };
}

/** The body for `POST /job-templates/:id/apply`, pinned to the revision the dialog showed. */
export function buildApplyBody(input: {
  template: CreateJobHumanStepsTemplate;
  projectId: string;
  sourceFileIds: string[];
  sourceLocale: string;
  targetLocales: string[];
  /** The version branch the files are on; the default branch when empty. */
  branch?: string | null;
  steps: Record<string, { assignment: JobTemplateResolvedAssignment }>;
  dueAt?: string;
  after?: string;
}): JobTemplateApplyBody {
  return {
    projectId: input.projectId,
    sourceFileIds: input.sourceFileIds,
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
    ...(input.branch ? { branch: input.branch } : {}),
    ...(input.after ? { after: input.after } : {}),
    ...(input.dueAt ? { dueAt: input.dueAt } : {}),
    ...(Object.keys(input.steps).length > 0 ? { steps: input.steps } : {}),
    revision: input.template.revision,
  };
}

/** How many jobs the template adds: one per step per file and language, plus an AI job per file. */
export function templateJobCount(
  template: CreateJobHumanStepsTemplate | null,
  fileCount: number,
  localeCount: number,
): number {
  if (!template || fileCount === 0 || localeCount === 0) return 0;
  const aiJobs = template.head === "ai_translate" ? fileCount : 0;
  return fileCount * localeCount * template.steps.length + aiJobs;
}

/**
 * Every job the dialog will make: with `apply_only` only the template's; with
 * `create_then_apply` the dialog's own jobs and then the template's.
 */
export function totalPlannedJobCount(input: {
  template: CreateJobHumanStepsTemplate | null;
  dialogJobCount: number;
  fileCount: number;
  localeCount: number;
}): number {
  const templateJobs = templateJobCount(input.template, input.fileCount, input.localeCount);
  switch (humanStepsMode(input.template)) {
    case "none":
      return input.dialogJobCount;
    case "apply_only":
      return templateJobs;
    case "create_then_apply":
      return input.dialogJobCount + templateJobs;
  }
}

/** The template a new job starts with: the project's default when it is still listed. */
export function defaultTemplateId(
  templates: readonly { id: string }[],
  projectDefault: string | null | undefined,
): string | null {
  if (!projectDefault) return null;
  return templates.some((template) => template.id === projectDefault) ? projectDefault : null;
}
