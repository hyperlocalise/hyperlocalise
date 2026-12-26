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
import { z } from "zod";

import { organizationMembershipRoleEnum } from "@/lib/database/schema/enums";
import { DIFFERENT_REVIEWER_MODES } from "@/lib/projects/jobs/different-reviewer";
import { MAX_JOBS_CREATED_PER_HOUR } from "@/lib/security/organization-job-rate";

/** At most this many steps in a template, and `all_earlier` looks this far back. */
export const MAX_JOB_TEMPLATE_STEPS = 10;
/**
 * At most this many jobs from one apply: files × languages × steps, plus an AI job per file.
 * An apply also has to fit the organization's hourly job rate, so it can never make more.
 */
export const MAX_JOB_TEMPLATE_APPLY_JOBS = MAX_JOBS_CREATED_PER_HOUR;
export const MAX_JOB_TEMPLATE_AUDIENCE = 20;

/**
 * What a person does in a step. `translate` is a person translating from scratch: it can only be
 * the first step of a template that does not start with AI translation, because a translate task
 * never comes after another job (`create-workflow-task-job.ts`).
 */
export const JOB_TEMPLATE_STEP_KINDS = ["translate", "post_edit", "proofread"] as const;
export type JobTemplateStepKind = (typeof JOB_TEMPLATE_STEP_KINDS)[number];

export const JOB_TEMPLATE_HEADS = ["none", "ai_translate"] as const;
export type JobTemplateHead = (typeof JOB_TEMPLATE_HEADS)[number];

export const JOB_TEMPLATE_STEP_ORDER_ERROR_CODE = "invalid_job_template_step_order";

/**
 * Why the steps cannot go in this order after this head, or null when they can: a translate step
 * must be the first step, and only when the template does not start with AI translation. The Go
 * service checks the same in `checkJobTemplateStepOrder` (apps/go-svc/settings-job-templates.go).
 */
export function jobTemplateStepOrderError(
  head: JobTemplateHead,
  steps: readonly { step: JobTemplateStepKind }[],
): string | null {
  const translateIndex = steps.findIndex((step) => step.step === "translate");
  if (translateIndex === -1) return null;
  if (translateIndex > 0 || steps.some((step, index) => index > 0 && step.step === "translate")) {
    return "A translate step can only be the first step.";
  }
  if (head === "ai_translate") {
    return "A template that starts with AI translation cannot have a translate step.";
  }
  return null;
}

const roleSchema = z.enum(organizationMembershipRoleEnum.enumValues);

/** A person (by WorkOS user id) or a team a task is for, narrowed to some roles when given. */
export const jobTemplateAudienceRowSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("user"),
    workosUserId: z.string().trim().min(1).max(128),
    roles: z.array(roleSchema).max(10).optional(),
  }),
  z.object({
    kind: z.literal("team"),
    teamId: z.uuid(),
    roles: z.array(roleSchema).max(10).optional(),
  }),
]);
export type JobTemplateAudienceRow = z.infer<typeof jobTemplateAudienceRowSchema>;

/**
 * Who does a step:
 *
 * - `direct`: one person;
 * - `claim`: the first of the people and teams to claim it;
 * - `auto`: one of them, picked when the task opens;
 * - `unassigned`: nobody yet; a manager gives it out later;
 * - `at_apply`: whoever applies the template must say, as one of the others.
 */
export const jobTemplateAssignmentSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("direct"), workosUserId: z.string().trim().min(1).max(128) }),
  z.object({
    mode: z.literal("claim"),
    audience: z.array(jobTemplateAudienceRowSchema).min(1).max(MAX_JOB_TEMPLATE_AUDIENCE),
  }),
  z.object({
    mode: z.literal("auto"),
    audience: z.array(jobTemplateAudienceRowSchema).min(1).max(MAX_JOB_TEMPLATE_AUDIENCE),
    strategy: z.enum(["least_busy", "round_robin", "first"]).default("least_busy"),
  }),
  z.object({ mode: z.literal("unassigned") }),
  z.object({ mode: z.literal("at_apply") }),
]);
export type JobTemplateAssignment = z.infer<typeof jobTemplateAssignmentSchema>;

/** An assignment given when applying: any mode but `at_apply`. */
export const jobTemplateApplyAssignmentSchema = jobTemplateAssignmentSchema.refine(
  (assignment) => assignment.mode !== "at_apply",
  { message: "Say who does the step" },
);
export type JobTemplateResolvedAssignment = Exclude<JobTemplateAssignment, { mode: "at_apply" }>;

export const jobTemplateStepSchema = z.object({
  /** Stable within the template, such as `pe` or `proofread`. Recorded on each job it makes. */
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{1,32}$/, "Use 1 to 32 lowercase letters, digits or underscores"),
  step: z.enum(JOB_TEMPLATE_STEP_KINDS),
  /** Title prefix for the step's tasks; "Translate", "Post-edit" or "Proofread" when empty. */
  title: z.string().trim().max(120).optional(),
  assignment: jobTemplateAssignmentSchema,
  /** Due this many hours after the task is made. Empty means no due date. */
  dueInHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 365)
    .optional(),
  /** Who may not own the step's task: see `different-reviewer.ts`. Ignored on the first step. */
  differentReviewer: z.enum(DIFFERENT_REVIEWER_MODES).optional(),
  /** With claim: tell the managers when nobody claimed the task this long after it opened. */
  claimWithinHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .optional(),
});
export type JobTemplateStep = z.infer<typeof jobTemplateStepSchema>;

export const jobTemplateStepsSchema = z
  .array(jobTemplateStepSchema)
  .min(1)
  .max(MAX_JOB_TEMPLATE_STEPS)
  .refine((steps) => new Set(steps.map((step) => step.id)).size === steps.length, {
    message: "Each step needs its own id",
  });

const jobTemplateFields = {
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000),
  head: z.enum(JOB_TEMPLATE_HEADS),
  steps: jobTemplateStepsSchema,
};

export const jobTemplateBodySchema = z
  .object({
    ...jobTemplateFields,
    description: jobTemplateFields.description.default(""),
    head: jobTemplateFields.head.default("none"),
  })
  .superRefine((body, context) => {
    const message = jobTemplateStepOrderError(body.head, body.steps);
    if (message) context.addIssue({ code: "custom", path: ["steps"], message });
  });
export type JobTemplateBody = z.infer<typeof jobTemplateBodySchema>;

/**
 * Built from the fields without their create defaults: zod applies a default inside
 * `.partial()`, so a save that left out the description or head would reset them.
 */
export const jobTemplateUpdateSchema = z
  .object(jobTemplateFields)
  .partial()
  .extend({
    /** The revision the edit started from; a stale one is refused with 409. */
    expectedRevision: z.number().int().min(1),
  });

/** What to apply a template to, and how this apply differs from the template. */
export const jobTemplateApplyBodySchema = z.object({
  projectId: z.string().trim().min(1).max(256),
  sourceFileIds: z.array(z.string().trim().min(1).max(128)).min(1).max(100),
  /** The project's source locale when empty. */
  sourceLocale: z.string().trim().min(1).max(32).optional(),
  /** Every project target locale when empty. */
  targetLocales: z.array(z.string().trim().min(1).max(32)).max(100).optional(),
  /** A job every chain comes after. Not with a template that starts with AI translation or a translate step. */
  after: z.string().trim().min(1).max(128).optional(),
  /** Due date of each chain's last step; earlier steps keep their `dueInHours`. */
  dueAt: z.iso.datetime({ offset: true }).optional(),
  branch: z.string().trim().min(1).max(128).optional(),
  /** Per step id: who does it this time. Required for a step whose assignment is `at_apply`. */
  steps: z
    .record(z.string(), z.object({ assignment: jobTemplateApplyAssignmentSchema }))
    .optional(),
  /** Apply only if the template is still at this revision, as a published workflow pins it. */
  revision: z.number().int().min(1).optional(),
});
export type JobTemplateApplyBody = z.infer<typeof jobTemplateApplyBodySchema>;

export type JobTemplateRecord = {
  id: string;
  name: string;
  description: string;
  revision: number;
  head: JobTemplateHead;
  steps: JobTemplateStep[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/** One file and language's jobs, in order, as apply and preview return them. */
export type JobTemplateChain = {
  chainId: string;
  sourceFileId: string;
  targetLocale: string;
  jobs: {
    id: string;
    /** The template step, or null for the AI job a template starts with. */
    stepId: string | null;
    kind: "translation" | "proofread";
    status: string;
    after: string | null;
  }[];
};

/** The HTTP status for each error the job template services return. */
export function jobTemplateErrorStatus(code: string): 400 | 404 | 409 | 429 {
  switch (code) {
    case "source_review_pending":
      return 409;
    case "job_template_not_found":
    case "project_not_found":
    case "source_file_not_found":
    case "after_job_not_found":
      return 404;
    case "job_template_name_taken":
    case "job_template_revision_conflict":
    case "job_template_archived":
    case "project_archived":
    case "idempotency_key_conflict":
    case "strings_in_active_task":
      return 409;
    case "organization_job_budget_exceeded":
      return 429;
    default:
      return 400;
  }
}
