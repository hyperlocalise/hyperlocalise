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
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { serverAnalytics } from "@/lib/analytics/server";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { db, schema } from "@/lib/database/client";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { failTranslationQaRun } from "@/lib/qa/run-project-qa-scan";
import { notifyQaScanFailed } from "@/lib/qa/qa-scan-notifications";
import { startTaskAnalysis } from "@/lib/reporting/task-analysis-start";
import type {
  JobQueue,
  ProviderAgentCommentQueue,
  ProviderAgentQaQueue,
  ProviderAgentTranslationQueue,
  ProviderAgentWritebackQueue,
  TranslationJobEventData,
  TranslationQaScanQueue,
} from "@/lib/workflow/types";

import { autoAssignTask, reassignReleasedTask } from "./auto-assign-task";
import { cancelNativeJob } from "./cancel-native-job";

/**
 * The parts of go-svc's job routes that need this app's workflow queues or workflow code
 * (apps/go-svc/project-org-job-*.go): giving an `auto` task out and cancelling jobs. For a new or
 * retried translation job, an agent run, a QA scan and a task's Reports analysis, go-svc writes the
 * rows and this app only starts the workflow.
 *
 * go-svc has already checked that the member may act on the job, so each action only keeps the
 * job to the member's organization. Called through `/api/internal/iris/job-action` with the
 * go-svc service token.
 */

export type GoSvcJobActionDeps = {
  jobQueue: JobQueue<TranslationJobEventData>;
  qaQueue: TranslationQaScanQueue;
  providerAgentTranslationQueue: ProviderAgentTranslationQueue;
  providerAgentQaQueue: ProviderAgentQaQueue;
  providerAgentCommentQueue: ProviderAgentCommentQueue;
  providerAgentWritebackQueue: ProviderAgentWritebackQueue;
};

const logger = createLogger("go-svc-job-actions");

type ActionResult = { status: number; body: Record<string, unknown> };

function fail(status: number, code: string, message: string): ActionResult {
  return { status, body: { error: code, message } };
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

/** Tells go-svc that a workflow did not start, so it can mark its row failed. */
const WORKFLOW_QUEUE_UNAVAILABLE = "workflow_queue_unavailable";
const MAX_STALE_QA_RUN_IDS = 20;

const bulkCancelPayloadSchema = z.object({
  jobIds: z.array(z.string().min(1).max(128)).min(1).max(MAX_BULK_CANCEL_JOB_IDS),
});

const translationJobStartSchema = z.object({
  jobId: z.string().min(1).max(128),
  projectId: z.string().min(1),
  created: z.boolean().optional(),
});

const agentRunStartSchema = z.object({ agentRunId: z.uuid() });

const qaScanStartSchema = z.object({
  projectId: z.string().min(1),
  runId: z.uuid(),
  leaseId: z.uuid(),
  staleRunIds: z.array(z.uuid()).max(MAX_STALE_QA_RUN_IDS).nullish(),
});

const taskAnalysisStartSchema = z.object({
  projectId: z.string().min(1),
  jobId: z.string().min(1).max(128),
  step: z.enum(["translation", "review"]),
  sourceLocale: z.string().min(1),
  targetLocales: z.array(z.string().min(1)),
  repositorySourceFileId: z.string().min(1).nullable(),
});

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
    case "agent_run_start":
      return agentRunStart(organizationId, payload, deps);
    case "jobs_bulk_cancel":
      return jobsBulkCancel(organizationId, userId, payload);
    case "translation_job_start":
      return translationJobStart(organizationId, payload, deps);
    case "qa_scan_start":
      return qaScanStart(organizationId, payload, deps);
    case "task_analysis_start":
      return taskAnalysisStart(organizationId, payload);
    default:
      return fail(400, "unknown_job_action", "Unknown job action");
  }
}

/**
 * Starts the workflow of a translation job go-svc queued, for a new job or a retry. Safe to call
 * twice: a job that has moved on is left alone, and the workflow claims a job only once.
 */
async function translationJobStart(
  organizationId: string,
  payload: Record<string, unknown>,
  deps: GoSvcJobActionDeps,
): Promise<ActionResult> {
  const parsed = translationJobStartSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "job and project are required");
  }
  const { jobId, projectId, created } = parsed.data;
  const [job] = await db
    .select({ status: schema.jobs.status, type: schema.translationJobDetails.type })
    .from(schema.jobs)
    .innerJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(
      and(
        eq(schema.jobs.id, jobId),
        eq(schema.jobs.organizationId, organizationId),
        eq(schema.jobs.projectId, projectId),
        eq(schema.jobs.kind, "translation"),
      ),
    )
    .limit(1);
  if (!job) {
    return fail(404, "job_not_found", "Job not found");
  }
  if (job.status !== "queued") {
    return ok({ started: false });
  }
  try {
    await deps.jobQueue.enqueue({ kind: "translation", jobId, projectId, type: job.type });
  } catch (error) {
    logger.error(
      { jobId, err: serializeErrorForLog(error) },
      "translation job workflow could not be started",
    );
    return fail(503, WORKFLOW_QUEUE_UNAVAILABLE, "Job queue is unavailable");
  }
  if (created) {
    serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.translationJobCreated, {
      status: "created",
      source: "translation_job",
    });
  } else {
    serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.jobRetried, {
      feature: "translation",
      source: "web",
    });
  }
  return ok({ started: true });
}

/** The queue that runs an agent run, from the action go-svc recorded on it. */
function agentRunQueue(action: unknown, deps: GoSvcJobActionDeps) {
  switch (action) {
    case "translate_with_agent":
      return deps.providerAgentTranslationQueue;
    case "review_with_agent":
      return deps.providerAgentQaQueue;
    case "leave_provider_comment":
      return deps.providerAgentCommentQueue;
    case "push_approved_changes":
      return deps.providerAgentWritebackQueue;
    default:
      return null;
  }
}

/**
 * Starts the workflow of an agent run go-svc queued (`project-org-job-agent-run-start.go`). go-svc
 * asks once for each run: a second workflow would fail the run the first one took.
 */
async function agentRunStart(
  organizationId: string,
  payload: Record<string, unknown>,
  deps: GoSvcJobActionDeps,
): Promise<ActionResult> {
  const parsed = agentRunStartSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "agent run is required");
  }
  const { agentRunId } = parsed.data;
  const runs = schema.agentRuns;
  const [run] = await db
    .select({ status: runs.status, kind: runs.kind, inputSnapshot: runs.inputSnapshot })
    .from(runs)
    .where(and(eq(runs.id, agentRunId), eq(runs.organizationId, organizationId)))
    .limit(1);
  if (!run) {
    return fail(404, "agent_run_not_found", "Agent run not found");
  }
  if (run.status !== "queued") {
    return ok({ started: false });
  }
  const queue = agentRunQueue(run.inputSnapshot.action, deps);
  if (!queue) {
    return fail(400, "invalid_provider_action", "Unknown provider action");
  }
  try {
    await queue.enqueue({ agentRunId, organizationId });
  } catch (error) {
    logger.error({ agentRunId, err: serializeErrorForLog(error) }, "agent run not started");
    serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.agentRunFailed, {
      status: "failed",
      source: run.kind,
    });
    return fail(503, WORKFLOW_QUEUE_UNAVAILABLE, "Agent run queue is unavailable");
  }
  return ok({ started: true });
}

/**
 * Starts the workflow of a QA scan go-svc claimed (`qa-report-scan-start.go`), and tells people
 * about the dead scans it replaced.
 */
async function qaScanStart(
  organizationId: string,
  payload: Record<string, unknown>,
  deps: GoSvcJobActionDeps,
): Promise<ActionResult> {
  const parsed = qaScanStartSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "project, run and lease are required");
  }
  const { projectId, runId, leaseId, staleRunIds } = parsed.data;
  const runs = schema.translationQaRuns;
  const ofProject = and(eq(runs.organizationId, organizationId), eq(runs.projectId, projectId));
  const [run] = await db
    .select({ id: runs.id })
    .from(runs)
    .where(
      and(eq(runs.id, runId), eq(runs.leaseId, leaseId), eq(runs.status, "running"), ofProject),
    )
    .limit(1);
  if (!run) {
    return fail(409, "scan_not_running", "The QA scan is not running");
  }
  if (staleRunIds?.length) {
    const stale = await db
      .select({ id: runs.id })
      .from(runs)
      .where(and(inArray(runs.id, staleRunIds), eq(runs.errorCode, "qa_scan_stale"), ofProject));
    for (const { id } of stale) {
      await notifyQaScanFailed(id);
    }
  }
  try {
    await deps.qaQueue.enqueue({ runId, organizationId, projectId, leaseId });
  } catch (error) {
    logger.error({ runId, projectId, err: serializeErrorForLog(error) }, "qa scan not started");
    await failTranslationQaRun({
      runId,
      errorCode: "qa_scan_enqueue_failed",
      errorMessage: error instanceof Error ? error.message : "qa scan could not be queued",
    });
    return fail(503, WORKFLOW_QUEUE_UNAVAILABLE, "The QA scan queue is unavailable");
  }
  return ok({ started: true });
}

/** Records the strings a new task for people was given, for Reports. Never fails the task. */
async function taskAnalysisStart(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const parsed = taskAnalysisStartSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "Invalid task analysis payload");
  }
  const [job] = await db
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.id, parsed.data.jobId),
        eq(schema.jobs.organizationId, organizationId),
        eq(schema.jobs.projectId, parsed.data.projectId),
      ),
    )
    .limit(1);
  if (!job) {
    return fail(404, "job_not_found", "Job not found");
  }
  await startTaskAnalysis({ organizationId, ...parsed.data });
  return ok({ started: true });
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
