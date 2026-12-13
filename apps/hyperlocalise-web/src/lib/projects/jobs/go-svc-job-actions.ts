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
import { z } from "zod";

import { isJobProviderActionAllowed } from "@/api/auth/capability-guards";
import { createJobAgentRunBodySchema } from "@/api/routes/project/agent-run.schema";
import { addKeyJobStringsBodySchema } from "@/api/routes/project/job.schema";
import {
  AI_CREDIT_EXHAUSTED_CODE,
  AI_FEATURES_CHECK_FAILED_CODE,
  ensureAiFeaturesAllowed,
} from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { createAgentRun, failAgentRun } from "@/lib/providers/agent-runs/agent-runs";
import { maybeEnqueueAutoWriteBackAfterProposalReview } from "@/lib/providers/agent-runs/tms-agent-automation-runner";
import {
  getJobProviderActionDefinition,
  isJobProviderActionAvailable,
} from "@/lib/providers/jobs/job-provider-actions";
import type {
  ProviderAgentCommentQueue,
  ProviderAgentQaQueue,
  ProviderAgentTranslationQueue,
  ProviderAgentWritebackQueue,
} from "@/lib/workflow/types";

import { autoAssignTask, reassignReleasedTask } from "./auto-assign-task";
import { cancelNativeJob } from "./cancel-native-job";
import { addKeyJobStrings, keyJobSelectionMessages, restartKeyJobTaskAnalysis } from "./key-job";

/**
 * The parts of go-svc's job routes that need this app's workflow queues or workflow code
 * (apps/go-svc/project-org-job-*.go): giving an `auto` task out, starting an agent run, the
 * write-back a proposal review may queue, cancelling jobs and adding strings to a key job.
 *
 * go-svc has already checked that the member may act on the job, so each action only keeps the
 * job to the member's organization. Called through `/api/internal/iris/job-action` with the
 * go-svc service token.
 */

export type GoSvcJobActionDeps = {
  providerAgentTranslationQueue: ProviderAgentTranslationQueue;
  providerAgentQaQueue: ProviderAgentQaQueue;
  providerAgentCommentQueue: ProviderAgentCommentQueue;
  providerAgentWritebackQueue: ProviderAgentWritebackQueue;
};

type ActionResult = { status: number; body: Record<string, unknown> };

function fail(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): ActionResult {
  return { status, body: { error: code, message, ...(details ? { details } : {}) } };
}

function ok(body: Record<string, unknown>, status = 200): ActionResult {
  return { status, body: { result: body } };
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Jobs cancelled at a time, so a page of jobs does not hold many connections. */
const BULK_CANCEL_CONCURRENCY = 5;
const MAX_BULK_CANCEL_JOB_IDS = 100;

const providerQaAgentActions = new Set(["review_with_agent"]);

const bulkCancelPayloadSchema = z.object({
  jobIds: z.array(z.string().min(1).max(128)).min(1).max(MAX_BULK_CANCEL_JOB_IDS),
});

export function serializeAgentRun(
  run: typeof schema.agentRuns.$inferSelect,
): Record<string, unknown> {
  return {
    ...run,
    startedAt: run.startedAt?.toISOString() ?? null,
    completedAt: run.completedAt?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
  };
}

export async function runGoSvcJobAction(
  action: string,
  payload: Record<string, unknown>,
  deps: GoSvcJobActionDeps,
): Promise<ActionResult> {
  const organizationId = asString(payload.organizationId);
  const userId = asString(payload.userId);
  if (!organizationId || !userId) {
    return fail(400, "invalid_request_body", "organization and user are required");
  }

  switch (action) {
    case "task_auto_assign":
      return taskAutoAssign(organizationId, payload);
    case "agent_run_create":
      return agentRunCreate(organizationId, userId, payload, deps);
    case "agent_run_auto_write_back":
      return agentRunAutoWriteBack(organizationId, payload, deps);
    case "jobs_bulk_cancel":
      return jobsBulkCancel(organizationId, userId, payload);
    case "key_job_add_strings":
      return keyJobAddStrings(organizationId, payload);
    default:
      return fail(400, "unknown_job_action", "Unknown job action");
  }
}

async function taskAutoAssign(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const jobId = asString(payload.jobId);
  if (!jobId) {
    return fail(400, "invalid_request_body", "job is required");
  }
  const outcome = payload.leaveOutReleasers
    ? await reassignReleasedTask({ organizationId, jobId })
    : await autoAssignTask({ organizationId, jobId });
  return ok({ ownerUserId: outcome.kind === "assigned" ? outcome.ownerUserId : null });
}

async function loadProviderJob(organizationId: string, jobId: string) {
  const [job] = await db
    .select({
      id: schema.jobs.id,
      projectId: schema.jobs.projectId,
      externalProviderKind: schema.externalJobDetails.providerKind,
      externalJobId: schema.externalJobDetails.externalJobId,
      externalTaskId: schema.externalJobDetails.externalTaskId,
    })
    .from(schema.jobs)
    .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
    .where(and(eq(schema.jobs.id, jobId), eq(schema.jobs.organizationId, organizationId)))
    .limit(1);
  return job ?? null;
}

async function agentRunCreate(
  organizationId: string,
  userId: string,
  payload: Record<string, unknown>,
  deps: GoSvcJobActionDeps,
): Promise<ActionResult> {
  const parsed = createJobAgentRunBodySchema.safeParse({
    action: payload.action,
    ...(payload.selectedFindings == null ? {} : { selectedFindings: payload.selectedFindings }),
  });
  if (!parsed.success) {
    return fail(400, "invalid_agent_run_payload", "Invalid agent run payload", {
      issues: parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })),
    });
  }
  const body = parsed.data;

  const [membership] = await db
    .select({ role: schema.organizationMemberships.role })
    .from(schema.organizationMemberships)
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, organizationId),
        eq(schema.organizationMemberships.userId, userId),
      ),
    )
    .limit(1);
  if (!membership || !isJobProviderActionAllowed(membership.role, body.action)) {
    return fail(403, "forbidden", "Insufficient permissions");
  }

  if (body.action === "translate_with_agent") {
    const allowed = await ensureAiFeaturesAllowed({ organizationId });
    if (!allowed.ok) {
      const status =
        allowed.error.code === AI_FEATURES_CHECK_FAILED_CODE
          ? 503
          : allowed.error.code === AI_CREDIT_EXHAUSTED_CODE
            ? 402
            : 403;
      return fail(status, allowed.error.code, allowed.error.message);
    }
  }

  const job = await loadProviderJob(organizationId, asString(payload.jobId));
  if (!job) {
    return fail(404, "job_not_found", "Job not found");
  }
  if (!job.externalProviderKind || !job.externalJobId) {
    return fail(
      409,
      "provider_job_required",
      "Agent runs are only available for provider-backed jobs",
    );
  }
  if (!isJobProviderActionAvailable(job.externalProviderKind, body.action)) {
    return fail(
      409,
      "provider_action_unavailable",
      "This provider action is not available for the connected TMS",
    );
  }
  const actionDefinition = getJobProviderActionDefinition(body.action);
  if (!actionDefinition) {
    return fail(400, "invalid_provider_action", "Unknown provider action");
  }

  const agentRun = await createAgentRun({
    organizationId,
    providerKind: job.externalProviderKind,
    externalJobId: job.externalJobId,
    externalTaskId: job.externalTaskId,
    kind: actionDefinition.agentRunKind,
    actorUserId: userId,
    inputSnapshot: {
      ...actionDefinition.inputSnapshot,
      action: body.action,
      hyperlocaliseJobId: job.id,
      projectId: job.projectId,
      ...(body.selectedFindings && body.selectedFindings.length > 0
        ? { selectedFindings: body.selectedFindings }
        : {}),
    },
    hyperlocaliseJobId: job.id,
  });

  const queue =
    body.action === "translate_with_agent"
      ? { queue: deps.providerAgentTranslationQueue, name: "translation" }
      : providerQaAgentActions.has(body.action)
        ? { queue: deps.providerAgentQaQueue, name: "QA" }
        : body.action === "leave_provider_comment"
          ? { queue: deps.providerAgentCommentQueue, name: "comment" }
          : body.action === "push_approved_changes"
            ? { queue: deps.providerAgentWritebackQueue, name: "write-back" }
            : null;
  if (queue) {
    try {
      await queue.queue.enqueue({ agentRunId: agentRun.id, organizationId });
    } catch (error) {
      await failAgentRun({
        runId: agentRun.id,
        organizationId,
        outputSummary: { code: "agent_run_queue_unavailable" },
        warnings: [
          error instanceof Error ? error.message : `agent ${queue.name} queue unavailable`,
        ],
      });
      return fail(503, "agent_run_queue_unavailable", `Agent ${queue.name} queue is unavailable`);
    }
  }

  return ok({ agentRun: serializeAgentRun(agentRun) }, 201);
}

async function agentRunAutoWriteBack(
  organizationId: string,
  payload: Record<string, unknown>,
  deps: GoSvcJobActionDeps,
): Promise<ActionResult> {
  const job = await loadProviderJob(organizationId, asString(payload.jobId));
  if (!job?.projectId || !job.externalProviderKind || !job.externalJobId) {
    return fail(404, "job_not_found", "Job not found");
  }
  const [project] = await db
    .select({ externalProviderCredentialId: schema.projects.externalProviderCredentialId })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, job.projectId),
        eq(schema.projects.organizationId, organizationId),
      ),
    )
    .limit(1);
  await maybeEnqueueAutoWriteBackAfterProposalReview({
    organizationId,
    projectId: job.projectId,
    providerCredentialId: project?.externalProviderCredentialId ?? null,
    hyperlocaliseJobId: job.id,
    externalProviderKind: job.externalProviderKind,
    externalJobId: job.externalJobId,
    externalTaskId: job.externalTaskId,
    queues: { providerAgentWritebackQueue: deps.providerAgentWritebackQueue },
  });
  return ok({});
}

async function jobsBulkCancel(
  organizationId: string,
  userId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const parsed = bulkCancelPayloadSchema.safeParse({ jobIds: payload.jobIds });
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "Job ids are required");
  }
  const accessWhere = eq(schema.jobs.organizationId, organizationId);
  const cascade = payload.cascade === true;
  // A cascade cancels whole chains: one at a time, so two selected jobs of one chain don't race.
  const jobs = await mapWithConcurrency(
    parsed.data.jobIds,
    cascade ? 1 : BULK_CANCEL_CONCURRENCY,
    async (jobId) => {
      const cancelled = await cancelNativeJob({
        organizationId,
        jobId,
        actorUserId: userId,
        accessWhere,
        cascade,
      });
      return isErr(cancelled)
        ? { id: jobId, outcome: "failed", error: cancelled.error.code }
        : {
            id: jobId,
            outcome: "cancelled",
            ...(cascade ? { cancelledLaterJobIds: cancelled.value.laterJobIds } : {}),
          };
    },
  );
  return ok({ jobs });
}

async function keyJobAddStrings(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const projectId = asString(payload.projectId);
  const jobId = asString(payload.jobId);
  const parsed = addKeyJobStringsBodySchema.safeParse({ stringIds: payload.stringIds });
  if (!projectId || !jobId || !parsed.success) {
    return fail(400, "invalid_job_payload", "Invalid job payload");
  }
  const added = await addKeyJobStrings({
    organizationId,
    projectId,
    jobId,
    stringIds: parsed.data.stringIds,
    accessWhere: eq(schema.jobs.organizationId, organizationId),
  });
  if (isErr(added)) {
    switch (added.error.code) {
      case "job_not_found":
        return fail(404, "job_not_found", "Job not found");
      case "not_key_job":
      case "job_not_open":
        return fail(409, added.error.code, "Strings can only be added to an open key job");
      case "no_strings_matched":
      case "too_many_strings":
      case "mixed_branches":
        return fail(400, added.error.code, keyJobSelectionMessages[added.error.code]);
      case "strings_in_active_task":
        return fail(409, added.error.code, added.error.message, added.error.details);
      default:
        return assertNever(added.error);
    }
  }
  if (added.value > 0) {
    await restartKeyJobTaskAnalysis({ organizationId, projectId, jobId });
  }
  return ok({ added: added.value });
}
