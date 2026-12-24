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
import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import type { ApplyJobTemplateResult } from "@/lib/projects/job-templates/apply-job-template";
import {
  jobTemplateApplyBodySchema,
  type JobTemplateApplyBody,
  type JobTemplateChain,
  type JobTemplateResolvedAssignment,
} from "@/lib/projects/job-templates/job-template-types";

import type { VisualJobTemplateStepAssignment, VisualWorkScope } from "../schema/types";
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";
import { parseWorkflowDueAt, readTaskAudienceRows, workflowIdList } from "./localization-actions";
import { resolveWorkScope, workOutput, type ResolvedWork } from "./work-scope";

/** Keys this step stores applications under, apart from those API clients send. */
const WORKFLOW_KEY_PREFIX = "visual-workflow:";

export type ApplyJobTemplateActionInput = {
  organizationId: string;
  /** Run, node and iteration: a retried slice gets back the chains its first try made. */
  idempotencyKey?: string;
  /** The workflow that runs the step; its author is told about the tasks as their maker. */
  visualWorkflowId?: string;
  templateId: string;
  templateRevision?: number;
  projectId: string;
  /** One id, a comma list or an earlier step's list. Ignored with a scope. */
  sourceFileIds: unknown;
  /** Comma list or an earlier step's list; every project language when empty. Ignored with a scope. */
  targetLocales: unknown;
  scope?: VisualWorkScope;
  /** The run's trigger payload and the outputs of earlier steps, which the scope may read. */
  trigger: Record<string, unknown>;
  nodes: Record<string, Record<string, unknown>>;
  afterJobId?: unknown;
  dueAt?: string;
  stepAssignments?: Record<string, VisualJobTemplateStepAssignment>;
  now?: Date;
};

/** What applying needs from outside: the apply itself and a lookup of an earlier one. */
export type ApplyJobTemplateActionDeps = {
  applyJobTemplate: typeof import("@/lib/projects/job-templates/apply-job-template").applyJobTemplate;
  findApplication: (input: {
    organizationId: string;
    idempotencyKey: string;
  }) => Promise<Omit<ApplyJobTemplateResult, "replayed"> | null>;
  createJobQueue: () => Parameters<
    typeof import("@/lib/projects/job-templates/apply-job-template").applyJobTemplate
  >[0]["jobQueue"];
};

function failure(
  code: string,
  message: string,
  details?: Record<string, unknown>,
): VisualWorkflowNodeExecutionResult {
  return { ok: false, error: { code, message, ...(details ? { details } : {}) } };
}

/** The idempotency key the step applies with, apart from keys API clients choose. */
export function jobTemplateStepIdempotencyKey(idempotencyKey: string): string {
  return `${WORKFLOW_KEY_PREFIX}${idempotencyKey}`;
}

/**
 * Who does each overridden step, as apply takes it. A row's value may hold several ids, typed or
 * from an earlier step, and each becomes its own audience entry.
 */
export function readStepAssignments(
  stepAssignments: Record<string, VisualJobTemplateStepAssignment> | undefined,
):
  | { ok: true; steps: Record<string, { assignment: JobTemplateResolvedAssignment }> }
  | { ok: false; result: VisualWorkflowNodeExecutionResult } {
  const steps: Record<string, { assignment: JobTemplateResolvedAssignment }> = {};
  for (const [stepId, row] of Object.entries(stepAssignments ?? {})) {
    if (row.assignmentMode === "direct") {
      const [workosUserId, ...others] = workflowIdList(row.assigneeWorkosUserId ?? "");
      if (!workosUserId || others.length > 0) {
        return {
          ok: false,
          result: failure(
            "missing_step_assignee",
            "Choose one person for each template step this workflow assigns.",
            { stepId },
          ),
        };
      }
      steps[stepId] = { assignment: { mode: "direct", workosUserId } };
      continue;
    }
    const audience = readTaskAudienceRows(row.assignTo ?? []);
    if ("error" in audience) {
      return { ok: false, result: failure("invalid_task_audience", audience.error, { stepId }) };
    }
    if (audience.entries.length === 0) {
      return {
        ok: false,
        result: failure(
          "missing_task_audience",
          "Choose the people or teams for each template step this workflow assigns.",
          { stepId },
        ),
      };
    }
    const entries = audience.entries.map((entry) =>
      entry.kind === "user"
        ? {
            kind: "user" as const,
            workosUserId: entry.workosUserId,
            ...(entry.roles?.length ? { roles: entry.roles } : {}),
          }
        : {
            kind: "team" as const,
            teamId: entry.teamId,
            ...(entry.roles?.length ? { roles: entry.roles } : {}),
          },
    );
    steps[stepId] = {
      assignment:
        row.assignmentMode === "auto"
          ? { mode: "auto", audience: entries, strategy: row.autoStrategy ?? "least_busy" }
          : { mode: "claim", audience: entries },
    };
  }
  return { ok: true, steps };
}

/** The step's outputs from the chains apply made: every chain's jobs, and its first and last. */
export function applyJobTemplateOutput(
  application: Omit<ApplyJobTemplateResult, "replayed">,
  work?: ResolvedWork,
): Record<string, unknown> {
  const chains = application.chains.map((chain: JobTemplateChain) => ({
    chainId: chain.chainId,
    sourceFileId: chain.sourceFileId,
    targetLocale: chain.targetLocale,
    jobIds: chain.jobs.map((job) => job.id),
    jobs: chain.jobs.map((job) => ({ jobId: job.id, stepId: job.stepId, status: job.status })),
  }));
  return {
    chains,
    firstJobIds: chains.flatMap((chain) => chain.jobIds.slice(0, 1)),
    lastJobIds: chains.flatMap((chain) => chain.jobIds.slice(-1)),
    jobCount: application.jobCount,
    templateRevision: application.template.revision,
    ...(work ? { work: workOutput(work) } : {}),
  };
}

/**
 * Applies a job template from a workflow: one chain of post-edit and proofread tasks per file and
 * language, all made at once or none. The revision pinned in the editor goes along, so a template
 * changed since then stops the step with `job_template_revision_conflict`.
 */
export async function runApplyJobTemplateAction(
  input: ApplyJobTemplateActionInput,
  deps?: ApplyJobTemplateActionDeps,
): Promise<VisualWorkflowNodeExecutionResult> {
  if (!input.templateId) {
    return failure("missing_job_template", "Choose a job template before applying one.");
  }
  if (!input.projectId) {
    return failure("missing_task_config", "Choose a project before applying a job template.");
  }
  const resolvedDeps = deps ?? (await defaultDeps());

  const idempotencyKey = input.idempotencyKey
    ? jobTemplateStepIdempotencyKey(input.idempotencyKey)
    : undefined;
  // An earlier try of this step already applied the template: its chains are this step's chains,
  // even when a due period now resolves to a later date.
  if (idempotencyKey) {
    const earlier = await resolvedDeps.findApplication({
      organizationId: input.organizationId,
      idempotencyKey,
    });
    if (earlier) return { ok: true, output: applyJobTemplateOutput(earlier) };
  }

  let work: ResolvedWork | undefined;
  let sourceFileIds: string[];
  let targetLocales: string[];
  if (input.scope) {
    const resolved = await resolveWorkScope({
      organizationId: input.organizationId,
      projectId: input.projectId,
      scope: input.scope,
      trigger: input.trigger,
      nodes: input.nodes,
    });
    if (isErr(resolved)) return failure(resolved.error.code, resolved.error.message);
    work = resolved.value;
    sourceFileIds = work.files.map((file) => file.sourceFileId);
    targetLocales = work.languages;
    if (sourceFileIds.length === 0 || targetLocales.length === 0) {
      // Nothing matched: no chain to make, as Assign task makes no task.
      return {
        ok: true,
        output: applyJobTemplateOutput(
          {
            template: { id: input.templateId, revision: input.templateRevision ?? 0 },
            chains: [],
            jobCount: 0,
          },
          work,
        ),
      };
    }
  } else {
    sourceFileIds = workflowIdList(input.sourceFileIds);
    targetLocales = workflowIdList(input.targetLocales);
    if (sourceFileIds.length === 0) {
      return failure("missing_task_config", "Choose the source files to apply the template to.");
    }
  }

  const afterJobIds = workflowIdList(input.afterJobId ?? "");
  if (afterJobIds.length > 1) {
    return failure(
      "after_job_ambiguous",
      "Every chain comes after one job. Wire a single job id into Comes after, or apply the template to each job's file.",
    );
  }
  const dueAt = parseWorkflowDueAt(input.dueAt, input.now);
  if (dueAt === undefined) {
    return failure(
      "invalid_due_date",
      "The due date is not a date, such as 2026-05-01T17:00Z, or a period, such as +3d.",
    );
  }
  const steps = readStepAssignments(input.stepAssignments);
  if (!steps.ok) return steps.result;

  const parsedBody = jobTemplateApplyBodySchema.safeParse({
    projectId: input.projectId,
    sourceFileIds,
    ...(targetLocales.length ? { targetLocales } : {}),
    ...(afterJobIds[0] ? { after: afterJobIds[0] } : {}),
    ...(dueAt ? { dueAt: dueAt.toISOString() } : {}),
    ...(work && work.branch !== DEFAULT_PROJECT_BRANCH_NAME ? { branch: work.branch } : {}),
    ...(Object.keys(steps.steps).length ? { steps: steps.steps } : {}),
    ...(input.templateRevision ? { revision: input.templateRevision } : {}),
  } satisfies Partial<JobTemplateApplyBody>);
  if (!parsedBody.success) {
    return failure(
      "apply_too_large",
      "Apply the template to at most 100 files and 100 languages at once.",
    );
  }

  const applied = await resolvedDeps.applyJobTemplate({
    organizationId: input.organizationId,
    templateId: input.templateId,
    body: parsedBody.data,
    idempotencyKey,
    visualWorkflowId: input.visualWorkflowId,
    jobQueue: resolvedDeps.createJobQueue(),
    now: input.now,
  });
  if (isErr(applied)) {
    return failure(applied.error.code, applied.error.message, applied.error.details);
  }
  return { ok: true, output: applyJobTemplateOutput(applied.value, work) };
}

async function defaultDeps(): Promise<ApplyJobTemplateActionDeps> {
  const [{ applyJobTemplate }, { createTranslationJobEventQueue }] = await Promise.all([
    import("@/lib/projects/job-templates/apply-job-template"),
    import("@/lib/workflow/queues"),
  ]);
  return {
    applyJobTemplate,
    findApplication: findJobTemplateApplication,
    createJobQueue: createTranslationJobEventQueue,
  };
}

/** The application an earlier try of the step stored under its key, whatever it asked for. */
async function findJobTemplateApplication(input: {
  organizationId: string;
  idempotencyKey: string;
}): Promise<Omit<ApplyJobTemplateResult, "replayed"> | null> {
  const [row] = await db
    .select({ result: schema.jobTemplateApplications.result })
    .from(schema.jobTemplateApplications)
    .where(
      and(
        eq(schema.jobTemplateApplications.organizationId, input.organizationId),
        eq(schema.jobTemplateApplications.idempotencyKey, input.idempotencyKey),
      ),
    )
    .limit(1);
  return row ? (row.result as Omit<ApplyJobTemplateResult, "replayed">) : null;
}
