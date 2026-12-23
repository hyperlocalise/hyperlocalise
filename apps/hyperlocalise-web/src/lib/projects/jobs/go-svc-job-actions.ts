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
import {
  PRODUCT_USAGE_ANALYTICS_EVENTS,
  productUsageSourceForActorKind,
} from "@/lib/analytics/events";
import { db, schema } from "@/lib/database/client";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { enqueueSourceFileIngestAfterUpload } from "@/lib/projects/files/source-file-ingest";
import { translationImportStatusSchema } from "@/lib/projects/files/translation-file-import-state-schema";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";
import { applyJobTemplate } from "@/lib/projects/job-templates/apply-job-template";
import {
  jobTemplateApplyBodySchema,
  jobTemplateErrorStatus,
} from "@/lib/projects/job-templates/job-template-types";
import { failTranslationQaRun } from "@/lib/qa/run-project-qa-scan";
import { notifyQaScanFailed } from "@/lib/qa/qa-scan-notifications";
import { startTaskAnalysis } from "@/lib/reporting/task-analysis-start";
import type {
  IssueAgentReplyQueue,
  JobQueue,
  ProviderAgentCommentQueue,
  ProviderAgentQaQueue,
  ProviderAgentTranslationQueue,
  ProviderAgentWritebackQueue,
  TranslationFileImportQueue,
  TranslationJobEventData,
  TranslationQaScanQueue,
} from "@/lib/workflow/types";

import { autoAssignTask, reassignReleasedTask } from "./auto-assign-task";
import { cancelNativeJob } from "./cancel-native-job";

/**
 * The parts of go-svc's job routes that need this app's workflow queues or workflow code
 * (apps/go-svc/project-org-job-*.go): giving an `auto` task out, cancelling jobs and applying a job
 * template (apps/go-svc/project-job-template-apply.go). For a new or
 * retried translation job, an agent run, a QA scan, a task's Reports analysis, a translation file
 * import and reading a source file, go-svc writes the rows and this app only starts the workflow.
 *
 * go-svc has already checked that the member may act on the job, so each action only keeps the
 * job to the member's organization. Called through `/api/internal/iris/job-action` with the
 * go-svc service token.
 */

export type GoSvcJobActionDeps = {
  jobQueue: JobQueue<TranslationJobEventData>;
  qaQueue: TranslationQaScanQueue;
  importQueue: TranslationFileImportQueue;
  providerAgentTranslationQueue: ProviderAgentTranslationQueue;
  providerAgentQaQueue: ProviderAgentQaQueue;
  providerAgentCommentQueue: ProviderAgentCommentQueue;
  providerAgentWritebackQueue: ProviderAgentWritebackQueue;
  issueAgentReplyQueue: IssueAgentReplyQueue;
};

const logger = createLogger("go-svc-job-actions");

type ActionResult = { status: number; body: Record<string, unknown> };

function fail(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): ActionResult {
  return { status, body: details ? { error: code, message, details } : { error: code, message } };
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
  /** A retry of the languages left. Without it the job runs all of its languages. */
  targetLocales: z.array(z.string().min(1)).min(1).optional(),
});

const agentRunStartSchema = z.object({ agentRunId: z.uuid() });

const issueAgentReplyStartSchema = z.object({
  replyId: z.uuid(),
  attempt: z.number().int().positive(),
});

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

const translationImportStartSchema = z.object({
  projectId: z.string().min(1),
  storedFileId: z.string().min(1).max(128),
});

/** What go-svc recorded on a translation import's file (`translationImportUploadSpec`). */
const translationImportMetadataSchema = z.object({
  sourcePath: z.string().min(1),
  targetLocale: z.string().min(1),
  branch: z.string().min(1),
  importStatus: translationImportStatusSchema,
  importProtections: z.object({
    allowEqualToSource: z.boolean(),
    overwriteApproved: z.boolean(),
  }),
  translationImport: z.object({ status: z.string() }),
});

/** go-svc sends at most this many ids at a time (`notificationEmailBatch`). */
const MAX_NOTIFICATION_EMAIL_IDS = 100;

const notificationEmailsStartSchema = z.object({
  notificationIds: z.array(z.uuid()).min(1).max(MAX_NOTIFICATION_EMAIL_IDS),
});

const jobTemplateApplySchema = z.object({
  templateId: z.uuid(),
  body: z.unknown(),
  idempotencyKey: z.string().trim().min(1).max(255).optional(),
  dryRun: z.boolean().optional(),
});

const sourceIngestStartSchema = z.object({
  projectId: z.string().min(1),
  sourceFileVersionId: z.uuid(),
  uploaded: z.boolean().optional(),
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
    case "issue_agent_reply_start":
      return issueAgentReplyStart(organizationId, payload, deps);
    case "jobs_bulk_cancel":
      return jobsBulkCancel(organizationId, userId, payload);
    case "translation_job_start":
      return translationJobStart(organizationId, payload, deps);
    case "qa_scan_start":
      return qaScanStart(organizationId, payload, deps);
    case "task_analysis_start":
      return taskAnalysisStart(organizationId, payload);
    case "translation_import_start":
      return translationImportStart(organizationId, userId, payload, deps);
    case "source_ingest_start":
      return sourceIngestStart(organizationId, payload);
    case "notification_emails_start":
      return notificationEmailsStart(organizationId, payload);
    case "job_template_apply":
      return jobTemplateApply(organizationId, userId, payload, deps);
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
  const { jobId, projectId, created, targetLocales } = parsed.data;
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
    await deps.jobQueue.enqueue({
      kind: "translation",
      jobId,
      projectId,
      type: job.type,
      ...(targetLocales ? { targetLocales } : {}),
    });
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
/**
 * Starts the Hyperlocalise agent's reply to a query comment, which go-svc recorded
 * (apps/go-svc/issue-comment-agent-reply.go). The workflow claims the reply, so a second start
 * does nothing.
 */
async function issueAgentReplyStart(
  organizationId: string,
  payload: Record<string, unknown>,
  deps: GoSvcJobActionDeps,
): Promise<ActionResult> {
  const parsed = issueAgentReplyStartSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "reply and attempt are required");
  }
  const { replyId, attempt } = parsed.data;
  try {
    await deps.issueAgentReplyQueue.enqueue({ replyId, attempt, organizationId });
  } catch (error) {
    logger.error({ replyId, err: serializeErrorForLog(error) }, "issue agent reply not started");
    return fail(503, WORKFLOW_QUEUE_UNAVAILABLE, "Agent reply queue is unavailable");
  }
  return ok({ started: true });
}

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

/**
 * Emails people who chose immediate email about notifications go-svc saved
 * (`apps/go-svc/issue-org-notify.go`). The digest tick leaves those people out.
 */
async function notificationEmailsStart(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const parsed = notificationEmailsStartSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "notifications are required");
  }
  const notifications = schema.issueNotifications;
  const rows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        inArray(notifications.id, parsed.data.notificationIds),
        eq(notifications.organizationId, organizationId),
      ),
    )
    .limit(MAX_NOTIFICATION_EMAIL_IDS);
  await issueNotificationEmailService.scheduleImmediateDelivery(rows.map((row) => row.id));
  return ok({ started: rows.length > 0 });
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

/**
 * Starts the import of a translation file go-svc stored and checked
 * (`apps/go-svc/project-file-actions.go`). The file's metadata says what the import does.
 */
async function translationImportStart(
  organizationId: string,
  userId: string,
  payload: Record<string, unknown>,
  deps: GoSvcJobActionDeps,
): Promise<ActionResult> {
  const parsed = translationImportStartSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "project and stored file are required");
  }
  const { projectId, storedFileId } = parsed.data;
  const files = schema.storedFiles;
  const [file] = await db
    .select({ filename: files.filename, metadata: files.metadata })
    .from(files)
    .where(
      and(
        eq(files.id, storedFileId),
        eq(files.organizationId, organizationId),
        eq(files.projectId, projectId),
      ),
    )
    .limit(1);
  const recorded = translationImportMetadataSchema.safeParse(file?.metadata);
  if (!file || !recorded.success) {
    return fail(404, "translation_import_not_found", "Import not found");
  }
  const metadata = recorded.data;
  if (metadata.translationImport.status !== "queued") {
    return ok({ started: false });
  }
  try {
    await deps.importQueue.enqueue({
      organizationId,
      projectId,
      storedFileId,
      sourcePath: metadata.sourcePath,
      targetLocale: metadata.targetLocale,
      actorUserId: userId,
      branchName: metadata.branch,
      importStatus: metadata.importStatus,
      translationFilename: file.filename,
      protections: metadata.importProtections,
    });
  } catch (error) {
    logger.error(
      { storedFileId, projectId, err: serializeErrorForLog(error) },
      "translation import not started",
    );
    return fail(503, WORKFLOW_QUEUE_UNAVAILABLE, "The import queue is unavailable");
  }
  return ok({ started: true });
}

/**
 * Starts reading the strings of a source file version go-svc recorded, or put back to `pending`
 * after its file's settings changed.
 */
async function sourceIngestStart(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const parsed = sourceIngestStartSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "project and source file version are required");
  }
  const { projectId, sourceFileVersionId, uploaded } = parsed.data;
  const versions = schema.repositorySourceFileVersions;
  const [version] = await db
    .select({
      storedFileId: versions.storedFileId,
      sourcePath: versions.sourcePath,
      sourceHash: versions.sourceHash,
      ingestState: versions.ingestState,
      reingestRequestedAt: versions.reingestRequestedAt,
    })
    .from(versions)
    .where(
      and(
        eq(versions.id, sourceFileVersionId),
        eq(versions.organizationId, organizationId),
        eq(versions.projectId, projectId),
      ),
    )
    .limit(1);
  if (!version) {
    return fail(404, "source_file_version_not_found", "Source file version not found");
  }
  if (uploaded) {
    serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.fileUploaded, {
      status: "created",
      source: productUsageSourceForActorKind("user"),
    });
  }
  if (version.ingestState !== "pending") {
    return ok({ started: false });
  }
  try {
    await enqueueSourceFileIngestAfterUpload({
      organizationId,
      projectId,
      storedFileId: version.storedFileId,
      sourceFileVersionId,
      sourcePath: version.sourcePath,
      sourceHash: version.sourceHash,
      // Already published once, so its upload automations must not run again.
      ...(version.reingestRequestedAt ? { reingest: true } : {}),
    });
  } catch (error) {
    logger.error(
      { sourceFileVersionId, projectId, err: serializeErrorForLog(error) },
      "source file ingest not started",
    );
    return fail(503, WORKFLOW_QUEUE_UNAVAILABLE, "The source file queue is unavailable");
  }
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
  // A selected job that an earlier one's cascade already cancelled counts as cancelled.
  const cancelledByCascade = new Set<string>();
  const jobs = await mapWithConcurrency(
    parsed.data.jobIds,
    cascade ? 1 : BULK_CANCEL_CONCURRENCY,
    async (jobId) => {
      if (cancelledByCascade.has(jobId)) {
        return { id: jobId, outcome: "cancelled", cancelledLaterJobIds: [] };
      }
      const cancelled = await cancelNativeJob({
        organizationId,
        jobId,
        actorUserId: userId,
        accessWhere,
        cascade,
      });
      if (isErr(cancelled)) {
        return { id: jobId, outcome: "failed", error: cancelled.error.code };
      }
      for (const laterJobId of cancelled.value.laterJobIds) {
        cancelledByCascade.add(laterJobId);
      }
      return {
        id: jobId,
        outcome: "cancelled",
        ...(cascade ? { cancelledLaterJobIds: cancelled.value.laterJobIds } : {}),
      };
    },
  );
  return ok({ jobs });
}

/**
 * Applies a job template for go-svc's `POST /v1/orgs/{slug}/job-templates/{templateId}/apply`.
 * go-svc has checked that the member may create jobs and open the body's project; this checks the
 * rest of the body and makes the jobs, starting the AI ones on the job queue.
 */
async function jobTemplateApply(
  organizationId: string,
  userId: string,
  payload: Record<string, unknown>,
  deps: GoSvcJobActionDeps,
): Promise<ActionResult> {
  const parsed = jobTemplateApplySchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "template is required");
  }
  const body = jobTemplateApplyBodySchema.safeParse(parsed.data.body);
  if (!body.success) {
    return fail(
      400,
      "invalid_job_template_payload",
      "Job template payload is invalid.",
      body.error.flatten(),
    );
  }
  const dryRun = parsed.data.dryRun === true;
  const result = await applyJobTemplate({
    organizationId,
    templateId: parsed.data.templateId,
    body: body.data,
    userId,
    idempotencyKey: parsed.data.idempotencyKey,
    jobQueue: deps.jobQueue,
    trigger: { kind: "user", userId },
    dryRun,
  });
  if (isErr(result)) {
    const { code, message, details } = result.error;
    return fail(jobTemplateErrorStatus(code), code, message, details);
  }
  const { replayed, ...application } = result.value;
  return ok({ application, replayed }, replayed || dryRun ? 200 : 201);
}
