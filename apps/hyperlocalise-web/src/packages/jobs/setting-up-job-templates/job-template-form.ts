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
  assignmentDraftFromAssignment,
  assignmentFromDraft,
  emptyAssignmentDraft,
  newDraftKey,
  type JobTemplateAssignmentDraft,
  type JobTemplateAssignmentDraftError,
} from "@/lib/projects/job-templates/job-template-assignment-draft";
import type {
  JobTemplateBody,
  JobTemplateRecord,
  JobTemplateStep,
  JobTemplateStepKind,
} from "@/lib/projects/job-templates/job-template-types";

/** As `MAX_JOB_TEMPLATE_STEPS` in `job-template-types.ts`, which is a server module. */
export const MAX_JOB_TEMPLATE_FORM_STEPS = 10;
export const MAX_DUE_IN_HOURS = 24 * 365;
export const MAX_CLAIM_WITHIN_HOURS = 24 * 30;
const MAX_NAME_LENGTH = 120;
const MAX_TITLE_LENGTH = 120;

export type JobTemplateDifferentReviewer = "none" | "previous" | "all_earlier";

export type JobTemplateStepDraft = {
  key: string;
  /** The step's stable id; kept as is when editing so jobs already made still match it. */
  id: string;
  step: JobTemplateStepKind;
  title: string;
  assignment: JobTemplateAssignmentDraft;
  /** Text from the number field; empty means none. */
  dueInHours: string;
  differentReviewer: JobTemplateDifferentReviewer;
  claimWithinHours: string;
};

export type JobTemplateFormValues = {
  name: string;
  description: string;
  /** Start with AI translation (`head: "ai_translate"`). */
  startWithAi: boolean;
  steps: JobTemplateStepDraft[];
};

export type JobTemplatePreset = "mtpe" | "tep" | "two_step_review" | "blank";

export type JobTemplateStepErrors = {
  title?: "too_long";
  assignment?: JobTemplateAssignmentDraftError;
  dueInHours?: "invalid";
  claimWithinHours?: "invalid";
};

export type JobTemplateFormErrors = {
  name?: "required" | "too_long";
  /**
   * `translate_order`: a translate step that is not the first step, or in a template that starts
   * with AI translation (`jobTemplateStepOrderError` in `job-template-types.ts`).
   */
  steps?: "required" | "too_many" | "translate_order";
  stepErrors?: Record<string, JobTemplateStepErrors>;
};

const ID_PREFIX: Record<JobTemplateStepKind, string> = {
  translate: "tr",
  post_edit: "pe",
  proofread: "pr",
};

/**
 * Whether the steps can go in this order: a translate step only as the first step, and only when
 * the template does not start with AI translation. As `jobTemplateStepOrderError` in
 * `job-template-types.ts`, which is a server module.
 */
export function isJobTemplateStepOrderValid(
  startWithAi: boolean,
  steps: readonly { step: JobTemplateStepKind }[],
): boolean {
  return steps.every((step, index) => step.step !== "translate" || (index === 0 && !startWithAi));
}

/** A step id no other step uses: `pe`, `pr`, then `pe_2`, `pe_3` and so on. */
export function nextStepId(kind: JobTemplateStepKind, steps: readonly { id: string }[]): string {
  const taken = new Set(steps.map((step) => step.id));
  const base = ID_PREFIX[kind];
  if (!taken.has(base)) return base;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base}_${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function newStepDraft(
  kind: JobTemplateStepKind,
  steps: readonly { id: string }[],
  patch: Partial<JobTemplateStepDraft> = {},
): JobTemplateStepDraft {
  return {
    key: newDraftKey(),
    id: nextStepId(kind, steps),
    step: kind,
    title: "",
    assignment: emptyAssignmentDraft("at_apply"),
    dueInHours: "",
    // Template steps default to a reviewer independent of everyone before them.
    differentReviewer: steps.length === 0 ? "none" : "all_earlier",
    claimWithinHours: "",
    ...patch,
  };
}

/**
 * The starting points offered when making a template: MTPE, TEP, two reviews by different people,
 * or an empty one. Both reviews are proofread steps, so `reviewTitles` tell them apart.
 */
export function createJobTemplatePreset(
  preset: JobTemplatePreset,
  name = "",
  reviewTitles = { first: "", second: "" },
): JobTemplateFormValues {
  if (preset === "blank") {
    return { name, description: "", startWithAi: false, steps: [newStepDraft("post_edit", [])] };
  }
  if (preset === "two_step_review") {
    const first = newStepDraft("proofread", [], {
      title: reviewTitles.first,
      // Ignored while it is the first step; counts once a translate step is put before it.
      differentReviewer: "all_earlier",
    });
    const second = newStepDraft("proofread", [first], {
      title: reviewTitles.second,
      differentReviewer: "all_earlier",
    });
    return { name, description: "", startWithAi: true, steps: [first, second] };
  }
  const postEdit = newStepDraft("post_edit", [], { differentReviewer: "none" });
  const proofread = newStepDraft("proofread", [postEdit], { differentReviewer: "all_earlier" });
  return {
    name,
    description: "",
    startWithAi: preset === "mtpe",
    steps: [postEdit, proofread],
  };
}

export function jobTemplateFormFromRecord(record: JobTemplateRecord): JobTemplateFormValues {
  return {
    name: record.name,
    description: record.description,
    startWithAi: record.head === "ai_translate",
    steps: record.steps.map((step) => ({
      key: newDraftKey(),
      id: step.id,
      step: step.step,
      title: step.title ?? "",
      assignment: assignmentDraftFromAssignment(step.assignment),
      dueInHours: step.dueInHours ? String(step.dueInHours) : "",
      differentReviewer: step.differentReviewer ?? "none",
      claimWithinHours: step.claimWithinHours ? String(step.claimWithinHours) : "",
    })),
  };
}

/** Moves a step up (-1) or down (+1); out-of-range moves leave the list as it is. */
export function moveStep(
  steps: readonly JobTemplateStepDraft[],
  key: string,
  direction: -1 | 1,
): JobTemplateStepDraft[] {
  const from = steps.findIndex((step) => step.key === key);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= steps.length) return [...steps];
  const next = [...steps];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** A whole number of hours in range, `null` for an empty field, or `undefined` when invalid. */
function parseHours(text: string, max: number): number | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const hours = Number.parseInt(trimmed, 10);
  return hours >= 1 && hours <= max ? hours : undefined;
}

export type JobTemplateFormResult =
  | { ok: true; body: JobTemplateBody }
  | { ok: false; errors: JobTemplateFormErrors };

/** Checks the form and builds the create or update body. */
export function toJobTemplateBody(values: JobTemplateFormValues): JobTemplateFormResult {
  const errors: JobTemplateFormErrors = {};
  const name = values.name.trim();
  if (!name) errors.name = "required";
  else if (name.length > MAX_NAME_LENGTH) errors.name = "too_long";
  if (values.steps.length === 0) errors.steps = "required";
  else if (values.steps.length > MAX_JOB_TEMPLATE_FORM_STEPS) errors.steps = "too_many";
  else if (!isJobTemplateStepOrderValid(values.startWithAi, values.steps)) {
    errors.steps = "translate_order";
  }

  const stepErrors: Record<string, JobTemplateStepErrors> = {};
  const steps: JobTemplateStep[] = [];
  for (const [index, draft] of values.steps.entries()) {
    const stepError: JobTemplateStepErrors = {};
    const title = draft.title.trim();
    if (title.length > MAX_TITLE_LENGTH) stepError.title = "too_long";
    const assignment = assignmentFromDraft(draft.assignment);
    if (!assignment.ok) stepError.assignment = assignment.error;
    const dueInHours = parseHours(draft.dueInHours, MAX_DUE_IN_HOURS);
    if (dueInHours === undefined) stepError.dueInHours = "invalid";
    const usesClaim = draft.assignment.mode === "claim";
    const claimWithinHours = usesClaim
      ? parseHours(draft.claimWithinHours, MAX_CLAIM_WITHIN_HOURS)
      : null;
    if (claimWithinHours === undefined) stepError.claimWithinHours = "invalid";

    if (Object.keys(stepError).length > 0) {
      stepErrors[draft.key] = stepError;
      continue;
    }
    if (!assignment.ok) continue;
    steps.push({
      id: draft.id,
      step: draft.step,
      ...(title ? { title } : {}),
      assignment: assignment.assignment,
      ...(dueInHours ? { dueInHours } : {}),
      // The first step has nobody before it.
      differentReviewer: index === 0 ? "none" : draft.differentReviewer,
      ...(claimWithinHours ? { claimWithinHours } : {}),
    });
  }
  if (Object.keys(stepErrors).length > 0) errors.stepErrors = stepErrors;
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    body: {
      name,
      description: values.description.trim(),
      head: values.startWithAi ? "ai_translate" : "none",
      steps,
    },
  };
}
