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
import { randomUUID } from "node:crypto";

import { and, eq, notExists, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";

import {
  isJobCreateAllowed,
  isJobMutationAllowed,
  isJobProviderActionAllowed,
  isReviewApproveAllowed,
} from "@/api/auth/capability-guards";
import { buildAccessibleJobsWhere, canAccessStoredFile } from "@/api/auth/team-access";
import { isInVendorTeam } from "@/api/auth/vendor-access";
import { rejectIfAiFeaturesUnavailable } from "@/api/billing/ai-features-response";
import { workosAuthMiddleware, type ApiAuthContext, type AuthVariables } from "@/api/auth/workos";
import { validationErrorResponse } from "@/api/errors";
import {
  badRequestResponse,
  conflictResponse,
  forbiddenResponse,
  internalErrorResponse,
  notFoundResponse,
  serviceUnavailableResponse,
} from "@/api/response.schema";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import { db, schema } from "@/lib/database/client";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";
import { startTaskAnalysis } from "@/lib/reporting/task-analysis-start";
import {
  ensureRepositorySourceFileVersionForStoredFile,
  getStoredFileForJobScope,
} from "@/lib/file-storage/records";
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";
import {
  formatUsageControlError,
  reserveUsageEvent,
  usageFeatureIds,
} from "@/lib/billing/usage-control";
import {
  addKeyJobStrings,
  keyJobKeyCountSql,
  insertKeyJobKeys,
  KeyJobSelectionFailure,
  keyJobInputPayload,
  restartKeyJobTaskAnalysis,
  keyJobSelectionMessages,
} from "@/lib/projects/jobs/key-job";
import { isErr } from "@/lib/primitives/result/results";
import {
  enqueueJobCreatedActivity,
  enqueueJobFailedActivity,
  enqueueJobRetriedActivity,
} from "@/lib/activity-log/job-automation-events";
import { recordJobEvents } from "@/lib/job-events/job-events-writer";
import {
  enqueueJobDeletedActivity,
  enqueueJobUpdatedActivity,
  taskAssignmentSummary,
  enqueueTaskClaimActivity,
  jobUpdatedFields,
} from "@/lib/activity-log/job-automation-events";
import {
  assertOrganizationCanEnqueueTranslationJobInTransaction,
  OrganizationJobBudgetExceededError,
} from "@/lib/security/organization-operation-budget";
import { getOrganizationJobById } from "@/lib/projects/jobs/organization-job-query-service";
import { taskStepOfJob } from "@/lib/projects/jobs/person-task";
import { mergeNativeFileTranslationJobMetadata } from "@/lib/projects/jobs/enqueue-file-translation-job";
import { enrichJobWithSourceFileDisplay } from "@/lib/projects/jobs/enrich-jobs-with-source-file-names";
import type {
  JobQueue,
  ProviderAgentCommentQueue,
  ProviderAgentQaQueue,
  ProviderAgentTranslationQueue,
  ProviderAgentWritebackQueue,
  TranslationJobEventData,
} from "@/lib/workflow/types";

import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";

import {
  projectForbiddenResponse,
  getOwnedProjectRecord,
  projectNotFoundResponse,
  scheduleProjectNotFoundDiagnostics,
} from "./project.shared";
import {
  applyAgentRunProposalReviewUpdates,
  applyBulkAgentRunProposalReview,
  parseAgentRunProposalItems,
} from "@/lib/providers/agent-runs/agent-run-proposals";
import {
  createAgentRun,
  failAgentRun,
  getAgentRun,
  listAgentRuns,
  updateAgentRunChangedItems,
} from "@/lib/providers/agent-runs/agent-runs";
import {
  getJobProviderActionAvailability,
  getJobProviderActionDefinition,
  isJobProviderActionAvailable,
} from "@/lib/providers/jobs/job-provider-actions";
import { resolveProviderSourceFilesForJob } from "@/lib/providers/jobs/job-provider-source-files";
import { maybeEnqueueAutoWriteBackAfterProposalReview } from "@/lib/providers/agent-runs/tms-agent-automation-runner";

import {
  createJobAgentRunBodySchema,
  updateAgentRunProposalReviewBodySchema,
  workspaceAgentRunParamsSchema,
} from "./agent-run.schema";
import {
  addKeyJobStringsBodySchema,
  bulkJobActionBodySchema,
  createJobBodySchema,
  handOutTeamTaskBodySchema,
  jobParamsSchema,
  jobProjectParamsSchema,
  updateJobBodySchema,
  updateTaskAudienceBodySchema,
  workspaceJobParamsSchema,
  type BulkJobActionOutcome,
} from "./job.schema";
import { deleteNativeJobs } from "@/lib/projects/jobs/delete-native-jobs";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { updateNativeJob } from "@/lib/projects/jobs/update-native-job";
import { cancelNativeJob } from "@/lib/projects/jobs/cancel-native-job";
import { autoAssignTask, releaseTaskAndReassign } from "@/lib/projects/jobs/auto-assign-task";
import { refuseVendorOwnerUnlessFileTask } from "@/lib/projects/jobs/job-owner";
import { ownedFileTaskWhere } from "@/lib/projects/jobs/task-access";
import { handOutTeamTask } from "@/lib/projects/jobs/team-task";
import {
  claimTask,
  replaceTaskAudience,
  setTaskAudience,
  validateTaskAudience,
  type TaskAudienceEntryInput,
} from "@/lib/projects/jobs/task-audience";
import { markTaskDone } from "@/lib/projects/jobs/mark-task-done";
import { statusForTaskAfter } from "@/lib/projects/jobs/waiting-task";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { hasCapability, isWorkspaceOperatorRole } from "@/api/auth/policy";

type CreateJobRoutesOptions = {
  jobQueue: JobQueue<TranslationJobEventData>;
};

type CreateWorkspaceJobRoutesOptions = {
  jobQueue: JobQueue<TranslationJobEventData>;
  providerAgentTranslationQueue: ProviderAgentTranslationQueue;
  providerAgentQaQueue: ProviderAgentQaQueue;
  providerAgentCommentQueue: ProviderAgentCommentQueue;
  providerAgentWritebackQueue: ProviderAgentWritebackQueue;
};

const providerQaAgentActions = new Set(["review_with_agent"]);

const jobSelect = {
  id: schema.jobs.id,
  organizationId: schema.jobs.organizationId,
  projectId: schema.jobs.projectId,
  createdByUserId: schema.jobs.createdByUserId,
  ownerUserId: schema.jobs.ownerUserId,
  // The vendor team the task was given to: the first vendor team in its audience.
  ownerTeamId: sql<string | null>`(select vte.team_id from ${schema.jobAudienceEntries} vte
    join ${schema.teams} vt on vt.id = vte.team_id
    where vte.job_id = ${schema.jobs.id} and vt.is_vendor
    order by vte.position, vte.created_at limit 1)`,
  assigneeType: schema.jobs.assigneeType,
  kind: schema.jobs.kind,
  type: schema.translationJobDetails.type,
  status: schema.jobs.status,
  inputPayload: schema.jobs.inputPayload,
  outcomeKind: schema.translationJobDetails.outcomeKind,
  outcomePayload: schema.jobs.outcomePayload,
  lastError: schema.jobs.lastError,
  workflowRunId: schema.jobs.workflowRunId,
  interactionId: schema.jobs.interactionId,
  contextSnapshot: schema.jobs.contextSnapshot,
  reviewCriteria: schema.reviewJobDetails.criteria,
  reviewTargetLocale: schema.reviewJobDetails.targetLocale,
  reviewConfig: schema.reviewJobDetails.config,
  syncConnectorKind: schema.syncJobDetails.connectorKind,
  syncDirection: schema.syncJobDetails.direction,
  syncExternalIdentifiers: schema.syncJobDetails.externalIdentifiers,
  assetType: schema.assetManagementJobDetails.assetType,
  assetOperation: schema.assetManagementJobDetails.operation,
  assetConfig: schema.assetManagementJobDetails.config,
  externalProviderKind: schema.externalJobDetails.providerKind,
  externalJobId: schema.externalJobDetails.externalJobId,
  externalTaskId: schema.externalJobDetails.externalTaskId,
  externalStatus: schema.externalJobDetails.externalStatus,
  externalTitle: schema.externalJobDetails.title,
  externalDueDate: schema.externalJobDetails.dueDate,
  dueAt: schema.jobs.dueAt,
  externalTargetLocales: schema.externalJobDetails.targetLocales,
  externalAssignedUsers: schema.externalJobDetails.assignedUsers,
  externalUrl: schema.externalJobDetails.externalUrl,
  externalSyncState: schema.externalJobDetails.syncState,
  externalProviderPayload: schema.externalJobDetails.providerPayload,
  linkedJobId: schema.externalJobDetails.linkedJobId,
  afterJobId: schema.jobs.afterJobId,
  createdAt: schema.jobs.createdAt,
  updatedAt: schema.jobs.updatedAt,
  completedAt: schema.jobs.completedAt,
  keyCount: keyJobKeyCountSql,
};

const jobWithProjectSelect = {
  ...jobSelect,
  projectName: schema.projects.name,
};

async function getOwnedJob(projectId: string, jobId: string) {
  const [job] = await db
    .select(jobSelect)
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .leftJoin(schema.reviewJobDetails, eq(schema.reviewJobDetails.jobId, schema.jobs.id))
    .leftJoin(schema.syncJobDetails, eq(schema.syncJobDetails.jobId, schema.jobs.id))
    .leftJoin(
      schema.assetManagementJobDetails,
      eq(schema.assetManagementJobDetails.jobId, schema.jobs.id),
    )
    .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
    .where(and(eq(schema.jobs.projectId, projectId), eq(schema.jobs.id, jobId)))
    .limit(1);

  return job ? enrichJobWithSourceFileDisplay(job) : null;
}

async function retryableJobWhere(auth: ApiAuthContext, jobId: string) {
  return and(
    eq(schema.jobs.id, jobId),
    await buildAccessibleJobsWhere(auth),
    eq(schema.jobs.kind, "translation"),
    or(eq(schema.jobs.status, "queued"), eq(schema.jobs.status, "failed")),
  );
}

async function activeJobWhere(auth: ApiAuthContext, jobId: string) {
  return and(
    eq(schema.jobs.id, jobId),
    await buildAccessibleJobsWhere(auth),
    // Include waiting_for_review so native proofread jobs (and review-gated
    // translation jobs) can be cancelled. Those that are not tasks for people
    // count toward the open-job budget while they wait.
    or(
      eq(schema.jobs.status, "queued"),
      eq(schema.jobs.status, "running"),
      eq(schema.jobs.status, "waiting_for_review"),
    ),
    // Provider mirrors stay in sync with the remote TMS. Local cancel /
    // mark-failed would leave the remote task active until the next sync
    // overwrites the local status.
    notExists(
      db
        .select({ jobId: schema.externalJobDetails.jobId })
        .from(schema.externalJobDetails)
        .where(eq(schema.externalJobDetails.jobId, schema.jobs.id)),
    ),
  );
}

async function agentActiveJobWhere(auth: ApiAuthContext, jobId: string) {
  return and(await activeJobWhere(auth, jobId), eq(schema.jobs.assigneeType, "agent"));
}

const validateProjectParams = validator("param", (value, c) => {
  const parsed = jobProjectParamsSchema.safeParse(value);

  if (!parsed.success) {
    return projectNotFoundResponse(c);
  }

  return parsed.data;
});

const validateTaskAudienceBody = validator("json", (value, c) => {
  const parsed = updateTaskAudienceBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_task_audience",
      "Invalid task audience payload",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateUpdateJobBody = validator("json", (value, c) => {
  const parsed = updateJobBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_job_update",
      "Invalid job update payload",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateHandOutTeamTaskBody = validator("json", (value, c) => {
  const parsed = handOutTeamTaskBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_job_update",
      "Invalid hand-out payload",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateBulkJobActionBody = validator("json", (value, c) => {
  const parsed = bulkJobActionBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_bulk_job_action",
      "Invalid bulk job action payload",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

/** Jobs one bulk action works on at a time, so a page of jobs does not hold many connections. */
const BULK_JOB_ACTION_CONCURRENCY = 5;

type BulkJobActionResult = { id: string; outcome: BulkJobActionOutcome; error?: string };

const validateWorkspaceJobParams = validator("param", (value, c) => {
  const parsed = workspaceJobParamsSchema.safeParse(value);

  if (!parsed.success) {
    return notFoundResponse(c, "job_not_found", "Job not found");
  }

  return parsed.data;
});

const validateCreateJobAgentRunBody = validator("json", (value, c) => {
  const parsed = createJobAgentRunBodySchema.safeParse(value);

  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_agent_run_payload",
      "Invalid agent run payload",
      parsed.error.issues,
    );
  }

  return parsed.data;
});

const validateWorkspaceAgentRunParams = validator("param", (value, c) => {
  const parsed = workspaceAgentRunParamsSchema.safeParse(value);

  if (!parsed.success) {
    return notFoundResponse(c, "agent_run_not_found", "Agent run not found");
  }

  return parsed.data;
});

const validateUpdateAgentRunProposalReviewBody = validator("json", (value, c) => {
  const parsed = updateAgentRunProposalReviewBodySchema.safeParse(value);

  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_agent_run_review_payload",
      "Invalid agent run review payload",
      parsed.error.issues,
    );
  }

  return parsed.data;
});

function serializeAgentRun(run: typeof schema.agentRuns.$inferSelect): Record<string, unknown> {
  return {
    ...run,
    startedAt: run.startedAt?.toISOString() ?? null,
    completedAt: run.completedAt?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
  };
}

async function enrichProviderBackedJob(
  job: Record<string, unknown>,
  options?: { actorUserId?: string | null },
) {
  if (!job.externalProviderKind || !job.projectId || !job.organizationId) {
    return job;
  }

  if (!job.externalJobId && !job.externalTaskId) {
    return job;
  }

  const providerKind =
    job.externalProviderKind as (typeof schema.externalTmsProviderKindEnum.enumValues)[number];

  const [providerSourceFiles, providerActions] = await Promise.all([
    resolveProviderSourceFilesForJob({
      organizationId: job.organizationId as string,
      projectId: job.projectId as string,
      providerKind,
      providerPayload: (job.externalProviderPayload as Record<string, unknown> | null) ?? null,
      jobId: job.id as string,
      externalJobId: (job.externalJobId as string | null) ?? null,
      externalTaskId: (job.externalTaskId as string | null) ?? null,
      actorUserId: options?.actorUserId,
    }),
    Promise.resolve(getJobProviderActionAvailability(providerKind)),
  ]);

  return {
    ...job,
    providerSourceFiles,
    providerActions,
  };
}

const validateCreateJobBody = validator("json", (value, c) => {
  const parsed = createJobBodySchema.safeParse(value);

  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_job_payload",
      "Invalid job payload",
      parsed.error.issues,
    );
  }

  return parsed.data;
});

/** Thrown inside the create transaction when `afterJobId` names no job of the project. */
class AfterJobNotFoundError extends Error {}

export function createJobRoutes(options: CreateJobRoutesOptions) {
  return new Hono<{ Variables: AuthVariables }>()
    .post("/", validateProjectParams, validateCreateJobBody, async (c) => {
      if (!isJobCreateAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }

      const params = c.req.valid("param");
      const payload = c.req.valid("json");
      const project = await getOwnedProjectRecord(c.var.auth, params.projectId);

      if (!project) {
        scheduleProjectNotFoundDiagnostics({
          auth: c.var.auth,
          projectId: params.projectId,
          route: "project.jobs.create",
        });
        return projectNotFoundResponse(c);
      }

      const inputPayload =
        payload.type === "string"
          ? payload.stringInput
          : payload.type === "file"
            ? payload.fileInput
            : keyJobInputPayload(payload.keysInput);
      const title = payload.title?.trim();
      const description = payload.description?.trim();
      // A key job is a task for people unless AI translation is asked for.
      const jobKind =
        payload.kind === "proofread" || (payload.type === "keys" && payload.kind !== "translation")
          ? "proofread"
          : "translation";

      // Only a task for people can wait: Retry would start the AI on a queued translation job.
      if (payload.afterJobId && jobKind !== "proofread") {
        return badRequestResponse(
          c,
          "translate_task_cannot_wait",
          "Only a proofread task can come after another job",
        );
      }

      let enrichedInputPayload = inputPayload;
      if (title || description) {
        enrichedInputPayload = {
          ...inputPayload,
          metadata: {
            ...inputPayload.metadata,
            ...(title ? { title } : {}),
            ...(description ? { description } : {}),
          },
        };
      }

      const localeValidation = validateJobLocalesAgainstProject(project, {
        sourceLocale: enrichedInputPayload.sourceLocale,
        targetLocales: enrichedInputPayload.targetLocales,
      });
      if (isErr(localeValidation)) {
        return badRequestResponse(c, localeValidation.error.code, localeValidation.error.message);
      }

      if (jobKind !== "proofread") {
        const aiFeaturesDenied = await rejectIfAiFeaturesUnavailable(
          c,
          c.var.auth.organization.localOrganizationId,
        );
        if (aiFeaturesDenied) {
          return aiFeaturesDenied;
        }
      }

      if ((payload.assignment || payload.claimWithinHours) && !payload.assignees) {
        return badRequestResponse(
          c,
          "invalid_job_assignees",
          "Name the assignees to give the task to",
        );
      }
      if (payload.assignees && payload.ownerWorkosUserId) {
        return badRequestResponse(
          c,
          "invalid_job_assignees",
          "Give the task an owner or assignees, not both",
        );
      }
      let audience: TaskAudienceEntryInput[] | null = null;
      if (payload.assignees) {
        if (!(jobKind === "proofread" && payload.type === "file")) {
          return badRequestResponse(
            c,
            "invalid_job_assignees",
            "Only a post-edit or proofread task on a file can be given to several people",
          );
        }
        const validated = await validateTaskAudience({
          organizationId: c.var.auth.organization.localOrganizationId,
          entries: payload.assignees,
        });
        if (isErr(validated)) {
          return badRequestResponse(c, validated.error.code, validated.error.message);
        }
        audience = validated.value;
      }

      let ownerUserId: string | null = null;
      if (payload.ownerWorkosUserId) {
        const [owner] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .innerJoin(
            schema.organizationMemberships,
            eq(schema.organizationMemberships.userId, schema.users.id),
          )
          .where(
            and(
              eq(schema.users.workosUserId, payload.ownerWorkosUserId),
              eq(
                schema.organizationMemberships.organizationId,
                c.var.auth.organization.localOrganizationId,
              ),
            ),
          )
          .limit(1);

        if (!owner) {
          return badRequestResponse(
            c,
            "owner_not_found",
            "Assigned owner must be an organization member",
          );
        }
        const vendorAllowed = await refuseVendorOwnerUnlessFileTask({
          organizationId: c.var.auth.organization.localOrganizationId,
          ownerUserId: owner.id,
          fileTask: jobKind === "proofread" && payload.type === "file",
        });
        if (isErr(vendorAllowed)) {
          return badRequestResponse(c, vendorAllowed.error.code, vendorAllowed.error.message);
        }
        ownerUserId = owner.id;
      }

      if (payload.type === "file") {
        const sourceFile = await getStoredFileForJobScope({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          fileId: payload.fileInput.sourceFileId,
        });

        if (
          !sourceFile ||
          !(await canAccessStoredFile(c.var.auth, {
            organizationId: sourceFile.organizationId,
            projectId: sourceFile.projectId,
            createdByUserId: sourceFile.createdByUserId,
          }))
        ) {
          return notFoundResponse(c, "source_file_not_found", "Source file not found");
        }

        const inferredFileFormat = inferSupportedTranslationFileFormat(sourceFile.filename);
        if (!inferredFileFormat) {
          return badRequestResponse(
            c,
            "unsupported_source_file_format",
            "Unsupported source file format",
          );
        }

        if (inferredFileFormat !== payload.fileInput.fileFormat) {
          return c.json(
            {
              error: "source_file_format_mismatch",
              message: "Source file format does not match the requested format",
              expectedFileFormat: inferredFileFormat,
            },
            400,
          );
        }

        const sourcePathFromFile =
          sourceFile.metadata &&
          typeof sourceFile.metadata === "object" &&
          !Array.isArray(sourceFile.metadata) &&
          typeof sourceFile.metadata.sourcePath === "string"
            ? sourceFile.metadata.sourcePath
            : undefined;

        enrichedInputPayload = {
          ...enrichedInputPayload,
          metadata: mergeNativeFileTranslationJobMetadata(sourceFile.filename, {
            ...(sourcePathFromFile ? { sourcePath: sourcePathFromFile } : {}),
            ...enrichedInputPayload.metadata,
          }),
        };
      }

      const jobId = `job_${randomUUID()}`;
      const isProofreadJob = jobKind === "proofread";
      let job;
      try {
        [job] = await db.transaction(async (tx) => {
          // A proofread job is a task for people: it runs no AI, so open jobs don't hold it
          // back. The hourly rate still applies.
          const jobBudget = await assertOrganizationCanEnqueueTranslationJobInTransaction(
            tx,
            c.var.auth.organization.localOrganizationId,
            { isPersonTask: isProofreadJob },
          );
          if (isErr(jobBudget)) {
            throw new OrganizationJobBudgetExceededError(jobBudget.error);
          }

          const afterStatus = payload.afterJobId
            ? await statusForTaskAfter(tx, {
                organizationId: c.var.auth.organization.localOrganizationId,
                projectId: params.projectId,
                afterJobId: payload.afterJobId,
              })
            : null;
          if (payload.afterJobId && !afterStatus) {
            throw new AfterJobNotFoundError();
          }

          const sourceFileVersion =
            payload.type === "file"
              ? await ensureRepositorySourceFileVersionForStoredFile({
                  db: tx,
                  organizationId: c.var.auth.organization.localOrganizationId,
                  projectId: params.projectId,
                  fileId: payload.fileInput.sourceFileId,
                  branchName: payload.fileInput.branch,
                })
              : null;

          const [createdJob] = await insertJobs(tx, {
            values: {
              id: jobId,
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              createdByUserId: c.var.auth.user.localUserId,
              ownerUserId,
              assigneeType: ownerUserId ? "user" : null,
              kind: jobKind,
              status: afterStatus ?? (isProofreadJob ? "waiting_for_review" : "queued"),
              inputPayload: enrichedInputPayload,
              dueAt: payload.dueAt ? new Date(payload.dueAt) : null,
              afterJobId: payload.afterJobId ?? null,
              ...(audience
                ? {
                    assignmentMode: payload.assignment?.mode ?? "claim",
                    autoStrategy:
                      payload.assignment?.mode === "auto"
                        ? (payload.assignment.strategy ?? "least_busy")
                        : null,
                    claimWithinHours: payload.claimWithinHours ?? null,
                  }
                : {}),
              excludeAfterJobOwner: Boolean(payload.differentReviewer && payload.afterJobId),
            },
            returning: "all",
          });
          if (audience) {
            await replaceTaskAudience(tx, {
              organizationId: c.var.auth.organization.localOrganizationId,
              jobId,
              entries: audience,
            });
          }

          const [details] = await tx
            .insert(schema.translationJobDetails)
            .values({
              jobId,
              type: payload.type,
              sourceFileVersionId: sourceFileVersion?.id ?? null,
            })
            .returning();

          if (payload.type === "keys") {
            const linked = await insertKeyJobKeys(tx, {
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              jobId,
              selection: payload.keysInput,
            });
            if (isErr(linked)) {
              throw new KeyJobSelectionFailure(linked.error);
            }
          }

          if (!isProofreadJob) {
            const usageEventResult = await reserveUsageEvent({
              db: tx,
              organizationId: c.var.auth.organization.localOrganizationId,
              featureId: usageFeatureIds.translationJobs,
              operationKey: `job:${jobId}:translation_jobs`,
              source: "translation_job_create",
              jobId,
              quantity: 1,
            });
            if (isErr(usageEventResult)) {
              throw new Error(formatUsageControlError(usageEventResult.error));
            }
          }

          return [
            {
              ...createdJob,
              type: details.type,
              repositorySourceFileId: sourceFileVersion?.repositorySourceFileId ?? null,
            },
          ];
        });
      } catch (error) {
        if (error instanceof OrganizationJobBudgetExceededError) {
          return c.json({ error: error.budgetError.code, message: error.budgetError.message }, 429);
        }
        if (error instanceof KeyJobSelectionFailure) {
          const { code } = error.selectionError;
          return badRequestResponse(c, code, keyJobSelectionMessages[code]);
        }
        if (error instanceof AfterJobNotFoundError) {
          return notFoundResponse(
            c,
            "after_job_not_found",
            "The earlier job is not in this project",
          );
        }
        throw error;
      }

      await enqueueJobCreatedActivity({
        actorCredentialId: null,
        actorKind: "user",
        actorUserId: c.var.auth.user.localUserId,
        jobId: job.id,
        kind: job.kind,
        organizationId: job.organizationId,
        projectId: job.projectId,
        status: job.status,
        taskStep: taskStepOfJob(job),
        assignment: audience
          ? taskAssignmentSummary({ mode: payload.assignment?.mode ?? "claim", entries: audience })
          : null,
      });

      // An `auto` task made open is given out now; a waiting one when it opens.
      if (audience && payload.assignment?.mode === "auto" && job.status === "waiting_for_review") {
        await autoAssignTask({ organizationId: job.organizationId, jobId: job.id });
      }

      // A proofread task runs no agent, so Reports records its strings now, in the background:
      // a file's strings, or the strings a task made of chosen strings was given.
      if (isProofreadJob && (job.repositorySourceFileId || job.type === "keys")) {
        await startTaskAnalysis({
          organizationId: job.organizationId,
          projectId: params.projectId,
          jobId: job.id,
          step: "review",
          sourceLocale: enrichedInputPayload.sourceLocale,
          targetLocales: enrichedInputPayload.targetLocales,
          repositorySourceFileId: job.repositorySourceFileId,
        });
      }

      if (!isProofreadJob) {
        try {
          await options.jobQueue.enqueue({
            kind: "translation",
            jobId: job.id,
            projectId: job.projectId ?? params.projectId,
            type: payload.type,
          });
        } catch (error) {
          await updateJobs(db, {
            set: {
              status: "failed",
              lastError:
                error instanceof Error ? error.message : "translation job queue unavailable",
            },
            where: and(eq(schema.jobs.projectId, params.projectId), eq(schema.jobs.id, job.id)),
          });

          await enqueueJobFailedActivity({
            actorCredentialId: null,
            actorKind: "user",
            actorUserId: c.var.auth.user.localUserId,
            errorCode: "queue_unavailable",
            jobId: job.id,
            kind: job.kind,
            organizationId: job.organizationId,
            projectId: job.projectId,
            status: "failed",
          });

          return serviceUnavailableResponse(c, "job_queue_unavailable", "Job queue is unavailable");
        }
      }

      const createdJob = await getOwnedJob(params.projectId, job.id);
      if (!createdJob) {
        throw new Error(`created translation job ${job.id} was not found after insert`);
      }

      return c.json({ job: createdJob }, 201);
    })
    .post(
      "/:jobId/keys",
      validator("param", (value, c) => {
        const parsed = jobParamsSchema.safeParse(value);
        return parsed.success ? parsed.data : notFoundResponse(c, "job_not_found", "Job not found");
      }),
      validator("json", (value, c) => {
        const parsed = addKeyJobStringsBodySchema.safeParse(value);
        return parsed.success
          ? parsed.data
          : validationErrorResponse(
              c,
              "invalid_job_payload",
              "Invalid job payload",
              parsed.error.issues,
            );
      }),
      async (c) => {
        if (!isJobMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const params = c.req.valid("param");
        const added = await addKeyJobStrings({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          jobId: params.jobId,
          stringIds: c.req.valid("json").stringIds,
          accessWhere: await buildAccessibleJobsWhere(c.var.auth),
        });
        if (isErr(added)) {
          switch (added.error.code) {
            case "job_not_found":
              return notFoundResponse(c, "job_not_found", "Job not found");
            case "not_key_job":
            case "job_not_open":
              return conflictResponse(
                c,
                added.error.code,
                "Strings can only be added to an open key job",
              );
            case "no_strings_matched":
            case "too_many_strings":
            case "mixed_branches":
              return badRequestResponse(
                c,
                added.error.code,
                keyJobSelectionMessages[added.error.code],
              );
            default:
              return assertNever(added.error);
          }
        }
        if (added.value > 0) {
          await restartKeyJobTaskAnalysis({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            jobId: params.jobId,
          });
        }
        return c.json({ added: added.value }, 200);
      },
    );
}

export function createWorkspaceJobRoutes(options: CreateWorkspaceJobRoutesOptions) {
  return (
    new Hono<{ Variables: AuthVariables }>()
      .use("*", workosAuthMiddleware)
      // Admins and localization managers work on many jobs at once from the jobs list. Each job
      // goes through the same rules as a single update, cancel or delete.
      .post("/bulk", validateBulkJobActionBody, async (c) => {
        if (
          !isWorkspaceOperatorRole(c.var.auth.membership.role) ||
          !isJobMutationAllowed(c.var.auth.membership.role) ||
          isInVendorTeam(c.var.auth)
        ) {
          return projectForbiddenResponse(c);
        }

        const body = c.req.valid("json");
        const organizationId = c.var.auth.organization.localOrganizationId;
        const actorUserId = c.var.auth.user.localUserId;
        const accessWhere = await buildAccessibleJobsWhere(c.var.auth);
        const actor = { actorCredentialId: null, actorKind: "user" as const, actorUserId };

        let results: BulkJobActionResult[];
        switch (body.action) {
          case "update": {
            const changedFields = jobUpdatedFields(body.changes);
            results = await mapWithConcurrency(
              body.jobIds,
              BULK_JOB_ACTION_CONCURRENCY,
              async (jobId): Promise<BulkJobActionResult> => {
                const updated = await updateNativeJob({
                  organizationId,
                  jobId,
                  body: body.changes,
                  accessWhere,
                  actorUserId: c.var.auth.user.localUserId,
                });
                if (isErr(updated)) {
                  return { id: jobId, outcome: "failed", error: updated.error.code };
                }
                await enqueueJobUpdatedActivity({
                  ...actor,
                  changedFields,
                  jobId: updated.value.id,
                  kind: updated.value.kind,
                  organizationId,
                  projectId: updated.value.projectId,
                });
                return { id: jobId, outcome: "updated" };
              },
            );
            break;
          }
          case "cancel": {
            results = await mapWithConcurrency(
              body.jobIds,
              BULK_JOB_ACTION_CONCURRENCY,
              async (jobId): Promise<BulkJobActionResult> => {
                const cancelled = await cancelNativeJob({
                  organizationId,
                  jobId,
                  actorUserId,
                  accessWhere,
                });
                return isErr(cancelled)
                  ? { id: jobId, outcome: "failed", error: cancelled.error.code }
                  : { id: jobId, outcome: "cancelled" };
              },
            );
            break;
          }
          case "delete": {
            const deleted = await deleteNativeJobs({
              organizationId,
              jobIds: body.jobIds,
              accessWhere,
            });
            await mapWithConcurrency(deleted, BULK_JOB_ACTION_CONCURRENCY, (job) =>
              enqueueJobDeletedActivity({
                ...actor,
                jobId: job.id,
                kind: job.kind,
                organizationId,
                projectId: job.projectId,
              }),
            );
            const deletedIds = new Set(deleted.map((job) => job.id));
            // Running jobs, provider mirrors and jobs out of reach stay, with one reason for all:
            // naming which would tell a caller about jobs they cannot see.
            results = body.jobIds.map((jobId) =>
              deletedIds.has(jobId)
                ? { id: jobId, outcome: "deleted" }
                : { id: jobId, outcome: "failed", error: "job_action_unavailable" },
            );
            break;
          }
          default:
            return assertNever(body);
        }

        return c.json({ jobs: results }, 200);
      })
      .get("/:jobId", validateWorkspaceJobParams, async (c) => {
        const params = c.req.valid("param");
        const job = await getOrganizationJobById(c.var.auth, params.jobId);

        if (!job) {
          return notFoundResponse(c, "job_not_found", "Job not found");
        }

        if (!job.externalProviderKind) {
          return notFoundResponse(c, "job_not_found", "Job not found");
        }

        return c.json(
          {
            job: await enrichProviderBackedJob(job, {
              actorUserId: c.var.auth.user.localUserId,
            }),
          },
          200,
        );
      })
      .get("/:jobId/agent-runs", validateWorkspaceJobParams, async (c) => {
        const params = c.req.valid("param");
        const organizationId = c.var.auth.organization.localOrganizationId;

        const [job] = await db
          .select({
            externalProviderKind: schema.externalJobDetails.providerKind,
            externalJobId: schema.externalJobDetails.externalJobId,
            externalTaskId: schema.externalJobDetails.externalTaskId,
          })
          .from(schema.jobs)
          .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
          .where(and(eq(schema.jobs.id, params.jobId), await buildAccessibleJobsWhere(c.var.auth)))
          .limit(1);

        if (!job) {
          return notFoundResponse(c, "job_not_found", "Job not found");
        }

        if (!job.externalProviderKind || !job.externalJobId) {
          return c.json({ agentRuns: [] }, 200);
        }

        const agentRuns = await listAgentRuns({
          organizationId,
          providerKind: job.externalProviderKind,
          externalJobId: job.externalJobId,
          externalTaskId: job.externalTaskId ?? undefined,
        });

        return c.json({ agentRuns: agentRuns.map(serializeAgentRun) }, 200);
      })
      .patch(
        "/:jobId/agent-runs/:agentRunId/review",
        validateWorkspaceAgentRunParams,
        validateUpdateAgentRunProposalReviewBody,
        async (c) => {
          if (!isReviewApproveAllowed(c.var.auth.membership.role)) {
            return projectForbiddenResponse(c);
          }

          const params = c.req.valid("param");
          const payload = c.req.valid("json");
          const organizationId = c.var.auth.organization.localOrganizationId;

          const [job] = await db
            .select({
              id: schema.jobs.id,
              projectId: schema.jobs.projectId,
              externalProviderKind: schema.externalJobDetails.providerKind,
              externalJobId: schema.externalJobDetails.externalJobId,
              externalTaskId: schema.externalJobDetails.externalTaskId,
            })
            .from(schema.jobs)
            .leftJoin(
              schema.externalJobDetails,
              eq(schema.externalJobDetails.jobId, schema.jobs.id),
            )
            .where(
              and(eq(schema.jobs.id, params.jobId), await buildAccessibleJobsWhere(c.var.auth)),
            )
            .limit(1);

          if (!job) {
            return notFoundResponse(c, "job_not_found", "Job not found");
          }

          if (!job.externalProviderKind || !job.externalJobId) {
            return conflictResponse(
              c,
              "provider_job_required",
              "Agent run review is only available for provider-backed jobs",
            );
          }

          const agentRun = await getAgentRun({
            runId: params.agentRunId,
            organizationId,
          });

          if (!agentRun || agentRun.hyperlocaliseJobId !== job.id) {
            return notFoundResponse(c, "agent_run_not_found", "Agent run not found");
          }

          if (agentRun.status !== "succeeded") {
            return conflictResponse(
              c,
              "agent_run_not_reviewable",
              "Only completed agent runs can be reviewed",
            );
          }

          if (agentRun.kind !== "translate" && agentRun.kind !== "qa_fix") {
            return conflictResponse(
              c,
              "agent_run_not_reviewable",
              "This agent run does not contain reviewable proposals",
            );
          }

          if (parseAgentRunProposalItems(agentRun.changedItems).length === 0) {
            return conflictResponse(
              c,
              "agent_run_not_reviewable",
              "This agent run does not contain proposals to review",
            );
          }

          const updatedRun = await updateAgentRunChangedItems({
            runId: agentRun.id,
            organizationId,
            changedItems: (currentRun) => {
              if (payload.updates && payload.updates.length > 0) {
                return applyAgentRunProposalReviewUpdates({
                  changedItems: currentRun.changedItems,
                  updates: payload.updates,
                });
              }

              if (payload.bulk) {
                const scope = payload.bulk.scope ?? "pending";
                const itemIds =
                  scope === "filtered"
                    ? (payload.bulk.itemIdsFilter ?? [])
                    : scope === "all"
                      ? undefined
                      : payload.bulk.itemIds;

                return applyBulkAgentRunProposalReview({
                  changedItems: currentRun.changedItems,
                  reviewState: payload.bulk.reviewState,
                  itemIds,
                  filter: scope === "all" ? "all" : "pending",
                });
              }

              return currentRun.changedItems;
            },
          });

          const hasAcceptedProposals = parseAgentRunProposalItems(updatedRun.changedItems).some(
            (proposal) => proposal.reviewState === "accepted",
          );

          if (
            hasAcceptedProposals &&
            job.projectId &&
            job.externalProviderKind &&
            job.externalJobId
          ) {
            const [project] = await db
              .select({
                externalProviderCredentialId: schema.projects.externalProviderCredentialId,
              })
              .from(schema.projects)
              .where(
                and(
                  eq(schema.projects.id, job.projectId),
                  eq(schema.projects.organizationId, organizationId),
                ),
              )
              .limit(1);

            try {
              await maybeEnqueueAutoWriteBackAfterProposalReview({
                organizationId,
                projectId: job.projectId,
                providerCredentialId: project?.externalProviderCredentialId ?? null,
                hyperlocaliseJobId: job.id,
                externalProviderKind: job.externalProviderKind,
                externalJobId: job.externalJobId,
                externalTaskId: job.externalTaskId,
                queues: {
                  providerAgentWritebackQueue: options.providerAgentWritebackQueue,
                },
              });
            } catch (error) {
              // Auto write-back failures are non-fatal; proposal review is already persisted.
              console.error("auto write-back enqueue failed after proposal review", {
                organizationId,
                jobId: job.id,
                agentRunId: updatedRun.id,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }

          return c.json({ agentRun: serializeAgentRun(updatedRun) }, 200);
        },
      )
      .post(
        "/:jobId/agent-runs",
        validateWorkspaceJobParams,
        validateCreateJobAgentRunBody,
        async (c) => {
          const params = c.req.valid("param");
          const payload = c.req.valid("json");

          if (!isJobProviderActionAllowed(c.var.auth.membership.role, payload.action)) {
            return projectForbiddenResponse(c);
          }

          const organizationId = c.var.auth.organization.localOrganizationId;

          if (payload.action === "translate_with_agent") {
            const aiFeaturesDenied = await rejectIfAiFeaturesUnavailable(c, organizationId);
            if (aiFeaturesDenied) {
              return aiFeaturesDenied;
            }
          }

          const [job] = await db
            .select({
              id: schema.jobs.id,
              projectId: schema.jobs.projectId,
              externalProviderKind: schema.externalJobDetails.providerKind,
              externalJobId: schema.externalJobDetails.externalJobId,
              externalTaskId: schema.externalJobDetails.externalTaskId,
            })
            .from(schema.jobs)
            .leftJoin(
              schema.externalJobDetails,
              eq(schema.externalJobDetails.jobId, schema.jobs.id),
            )
            .where(
              and(eq(schema.jobs.id, params.jobId), await buildAccessibleJobsWhere(c.var.auth)),
            )
            .limit(1);

          if (!job) {
            return notFoundResponse(c, "job_not_found", "Job not found");
          }

          if (!job.externalProviderKind || !job.externalJobId) {
            return conflictResponse(
              c,
              "provider_job_required",
              "Agent runs are only available for provider-backed jobs",
            );
          }

          if (!isJobProviderActionAvailable(job.externalProviderKind, payload.action)) {
            return conflictResponse(
              c,
              "provider_action_unavailable",
              "This provider action is not available for the connected TMS",
            );
          }

          const actionDefinition = getJobProviderActionDefinition(payload.action);
          if (!actionDefinition) {
            return badRequestResponse(c, "invalid_provider_action", "Unknown provider action");
          }

          const agentRun = await createAgentRun({
            organizationId,
            providerKind: job.externalProviderKind,
            externalJobId: job.externalJobId,
            externalTaskId: job.externalTaskId,
            kind: actionDefinition.agentRunKind,
            actorUserId: c.var.auth.user.localUserId,
            inputSnapshot: {
              ...actionDefinition.inputSnapshot,
              action: payload.action,
              hyperlocaliseJobId: job.id,
              projectId: job.projectId,
              ...(payload.selectedFindings && payload.selectedFindings.length > 0
                ? { selectedFindings: payload.selectedFindings }
                : {}),
            },
            hyperlocaliseJobId: job.id,
          });

          if (payload.action === "translate_with_agent") {
            try {
              await options.providerAgentTranslationQueue.enqueue({
                agentRunId: agentRun.id,
                organizationId,
              });
            } catch (error) {
              await failAgentRun({
                runId: agentRun.id,
                organizationId,
                outputSummary: { code: "agent_run_queue_unavailable" },
                warnings: [
                  error instanceof Error ? error.message : "agent translation queue unavailable",
                ],
              });

              return serviceUnavailableResponse(
                c,
                "agent_run_queue_unavailable",
                "Agent translation queue is unavailable",
              );
            }
          }

          if (providerQaAgentActions.has(payload.action)) {
            try {
              await options.providerAgentQaQueue.enqueue({
                agentRunId: agentRun.id,
                organizationId,
              });
            } catch (error) {
              await failAgentRun({
                runId: agentRun.id,
                organizationId,
                outputSummary: { code: "agent_run_queue_unavailable" },
                warnings: [error instanceof Error ? error.message : "agent QA queue unavailable"],
              });

              return serviceUnavailableResponse(
                c,
                "agent_run_queue_unavailable",
                "Agent QA queue is unavailable",
              );
            }
          }

          if (payload.action === "leave_provider_comment") {
            try {
              await options.providerAgentCommentQueue.enqueue({
                agentRunId: agentRun.id,
                organizationId,
              });
            } catch (error) {
              await failAgentRun({
                runId: agentRun.id,
                organizationId,
                outputSummary: { code: "agent_run_queue_unavailable" },
                warnings: [
                  error instanceof Error ? error.message : "agent comment queue unavailable",
                ],
              });

              return serviceUnavailableResponse(
                c,
                "agent_run_queue_unavailable",
                "Agent comment queue is unavailable",
              );
            }
          }

          if (payload.action === "push_approved_changes") {
            try {
              await options.providerAgentWritebackQueue.enqueue({
                agentRunId: agentRun.id,
                organizationId,
              });
            } catch (error) {
              await failAgentRun({
                runId: agentRun.id,
                organizationId,
                outputSummary: { code: "agent_run_queue_unavailable" },
                warnings: [
                  error instanceof Error ? error.message : "agent write-back queue unavailable",
                ],
              });

              return serviceUnavailableResponse(
                c,
                "agent_run_queue_unavailable",
                "Agent write-back queue is unavailable",
              );
            }
          }

          return c.json({ agentRun: serializeAgentRun(agentRun) }, 201);
        },
      )
      .post("/:jobId/retry", validateWorkspaceJobParams, async (c) => {
        if (!isJobMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const [job] = await db
          .select({
            id: schema.jobs.id,
            projectId: schema.jobs.projectId,
            kind: schema.jobs.kind,
            type: schema.translationJobDetails.type,
          })
          .from(schema.jobs)
          .innerJoin(
            schema.translationJobDetails,
            eq(schema.translationJobDetails.jobId, schema.jobs.id),
          )
          .where(await retryableJobWhere(c.var.auth, params.jobId))
          .limit(1);

        if (!job) {
          const [existingJob] = await db
            .select({ id: schema.jobs.id })
            .from(schema.jobs)
            .where(
              and(eq(schema.jobs.id, params.jobId), await buildAccessibleJobsWhere(c.var.auth)),
            )
            .limit(1);

          return existingJob
            ? conflictResponse(c, "job_action_unavailable", "Job action is not available")
            : notFoundResponse(c, "job_not_found", "Job not found");
        }

        // A key job for people has no run to retry; one for AI translation does.
        if (!job.projectId || !job.type || (job.type === "keys" && job.kind !== "translation")) {
          return conflictResponse(c, "job_action_unavailable", "Job action is not available");
        }

        const aiFeaturesDenied = await rejectIfAiFeaturesUnavailable(
          c,
          c.var.auth.organization.localOrganizationId,
        );
        if (aiFeaturesDenied) {
          return aiFeaturesDenied;
        }

        const projectId = job.projectId;
        const type = job.type;

        const retriedJob = await db.transaction(async (tx) => {
          const [updatedJob] = await updateJobs(tx, {
            set: {
              status: "queued",
              workflowRunId: null,
              lastError: null,
              outcomePayload: null,
              completedAt: null,
            },
            where: await retryableJobWhere(c.var.auth, params.jobId),
            returning: { id: schema.jobs.id, projectId: schema.jobs.projectId },
          });

          if (!updatedJob) {
            return null;
          }

          await tx
            .update(schema.translationJobDetails)
            .set({ outcomeKind: null })
            .where(eq(schema.translationJobDetails.jobId, params.jobId));

          return { id: updatedJob.id, projectId, type };
        });

        if (!retriedJob) {
          return conflictResponse(c, "job_action_unavailable", "Job action is not available");
        }

        await recordJobEvents({
          jobId: retriedJob.id,
          actorUserId: c.var.auth.user.localUserId,
          events: [{ type: "job_retried", payload: {} }],
        });

        await enqueueJobRetriedActivity({
          actorCredentialId: null,
          actorKind: "user",
          actorUserId: c.var.auth.user.localUserId,
          jobId: retriedJob.id,
          kind: job.kind,
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: retriedJob.projectId,
          status: "queued",
        });

        try {
          await options.jobQueue.enqueue({
            kind: "translation",
            jobId: retriedJob.id,
            projectId: retriedJob.projectId,
            type: retriedJob.type,
          });
        } catch (error) {
          await db.transaction(async (tx) => {
            await updateJobs(tx, {
              set: {
                status: "failed",
                lastError:
                  error instanceof Error ? error.message : "translation job queue unavailable",
                completedAt: new Date(),
              },
              where: and(
                eq(schema.jobs.id, params.jobId),
                await buildAccessibleJobsWhere(c.var.auth),
              ),
            });

            await tx
              .update(schema.translationJobDetails)
              .set({ outcomeKind: "error" })
              .where(eq(schema.translationJobDetails.jobId, params.jobId));
          });

          await enqueueJobFailedActivity({
            actorCredentialId: null,
            actorKind: "user",
            actorUserId: c.var.auth.user.localUserId,
            errorCode: "queue_unavailable",
            jobId: retriedJob.id,
            kind: "translation",
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: retriedJob.projectId,
            status: "failed",
          });

          return serviceUnavailableResponse(c, "job_queue_unavailable", "Job queue is unavailable");
        }

        const [updatedJob] = await db
          .select(jobWithProjectSelect)
          .from(schema.jobs)
          .leftJoin(
            schema.translationJobDetails,
            eq(schema.translationJobDetails.jobId, schema.jobs.id),
          )
          .leftJoin(schema.reviewJobDetails, eq(schema.reviewJobDetails.jobId, schema.jobs.id))
          .leftJoin(schema.syncJobDetails, eq(schema.syncJobDetails.jobId, schema.jobs.id))
          .leftJoin(
            schema.assetManagementJobDetails,
            eq(schema.assetManagementJobDetails.jobId, schema.jobs.id),
          )
          .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
          .leftJoin(
            schema.projects,
            and(
              eq(schema.projects.id, schema.jobs.projectId),
              eq(schema.projects.organizationId, schema.jobs.organizationId),
            ),
          )
          .where(and(eq(schema.jobs.id, params.jobId), await buildAccessibleJobsWhere(c.var.auth)))
          .limit(1);

        serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.jobRetried, {
          feature: "translation",
          source: "web",
        });

        return c.json({ job: updatedJob }, 200);
      })
      .post("/:jobId/mark-failed", validateWorkspaceJobParams, async (c) => {
        if (!isJobMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const updatedJob = await db.transaction(async (tx) => {
          const [job] = await updateJobs(tx, {
            set: {
              status: "failed",
              workflowRunId: null,
              lastError: "Marked failed by user",
              outcomePayload: {
                code: "manual_failure",
                message: "Marked failed by user",
              },
              completedAt: new Date(),
            },
            where: await agentActiveJobWhere(c.var.auth, params.jobId),
            returning: { id: schema.jobs.id, kind: schema.jobs.kind },
          });

          if (job?.kind === "translation") {
            await tx
              .update(schema.translationJobDetails)
              .set({ outcomeKind: "error" })
              .where(eq(schema.translationJobDetails.jobId, params.jobId));
          }

          return job;
        });

        if (!updatedJob) {
          const [existingJob] = await db
            .select({ id: schema.jobs.id })
            .from(schema.jobs)
            .where(
              and(eq(schema.jobs.id, params.jobId), await buildAccessibleJobsWhere(c.var.auth)),
            )
            .limit(1);

          return existingJob
            ? conflictResponse(c, "job_action_unavailable", "Job action is not available")
            : notFoundResponse(c, "job_not_found", "Job not found");
        }

        await recordJobEvents({
          jobId: updatedJob.id,
          actorUserId: c.var.auth.user.localUserId,
          events: [{ type: "job_marked_failed", payload: {} }],
        });

        await enqueueJobFailedActivity({
          actorCredentialId: null,
          actorKind: "user",
          actorUserId: c.var.auth.user.localUserId,
          errorCode: "manual_failure",
          jobId: updatedJob.id,
          kind: updatedJob.kind,
          organizationId: c.var.auth.organization.localOrganizationId,
          status: "failed",
        });

        const [job] = await db
          .select(jobWithProjectSelect)
          .from(schema.jobs)
          .leftJoin(
            schema.translationJobDetails,
            eq(schema.translationJobDetails.jobId, schema.jobs.id),
          )
          .leftJoin(schema.reviewJobDetails, eq(schema.reviewJobDetails.jobId, schema.jobs.id))
          .leftJoin(schema.syncJobDetails, eq(schema.syncJobDetails.jobId, schema.jobs.id))
          .leftJoin(
            schema.assetManagementJobDetails,
            eq(schema.assetManagementJobDetails.jobId, schema.jobs.id),
          )
          .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
          .leftJoin(
            schema.projects,
            and(
              eq(schema.projects.id, schema.jobs.projectId),
              eq(schema.projects.organizationId, schema.jobs.organizationId),
            ),
          )
          .where(and(eq(schema.jobs.id, params.jobId), await buildAccessibleJobsWhere(c.var.auth)))
          .limit(1);

        return c.json({ job }, 200);
      })
      .patch("/:jobId", validateWorkspaceJobParams, validateUpdateJobBody, async (c) => {
        if (!isJobMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const result = await updateNativeJob({
          organizationId: c.var.auth.organization.localOrganizationId,
          jobId: params.jobId,
          body,
          accessWhere: await buildAccessibleJobsWhere(c.var.auth),
          actorUserId: c.var.auth.user.localUserId,
        });

        if (isErr(result)) {
          switch (result.error.code) {
            case "job_not_found":
              return notFoundResponse(c, "job_not_found", "Job not found");
            case "provider_job_not_updatable":
              return conflictResponse(c, result.error.code, result.error.message);
            case "owner_not_found":
            case "assignee_not_assignable":
            case "vendor_owner_not_allowed":
            case "team_not_assignable":
            case "assignee_not_in_task_audience":
            case "project_required":
              return badRequestResponse(c, result.error.code, result.error.message);
            default:
              return internalErrorResponse(c);
          }
        }

        const [job] = await db
          .select(jobWithProjectSelect)
          .from(schema.jobs)
          .leftJoin(
            schema.translationJobDetails,
            eq(schema.translationJobDetails.jobId, schema.jobs.id),
          )
          .leftJoin(schema.reviewJobDetails, eq(schema.reviewJobDetails.jobId, schema.jobs.id))
          .leftJoin(schema.syncJobDetails, eq(schema.syncJobDetails.jobId, schema.jobs.id))
          .leftJoin(
            schema.assetManagementJobDetails,
            eq(schema.assetManagementJobDetails.jobId, schema.jobs.id),
          )
          .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
          .leftJoin(
            schema.projects,
            and(
              eq(schema.projects.id, schema.jobs.projectId),
              eq(schema.projects.organizationId, schema.jobs.organizationId),
            ),
          )
          .where(and(eq(schema.jobs.id, params.jobId), await buildAccessibleJobsWhere(c.var.auth)))
          .limit(1);

        if (!job) {
          return notFoundResponse(c, "job_not_found", "Job not found");
        }

        await enqueueJobUpdatedActivity({
          actorCredentialId: null,
          actorKind: "user",
          actorUserId: c.var.auth.user.localUserId,
          changedFields: jobUpdatedFields(body),
          jobId: job.id,
          kind: job.kind,
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: job.projectId,
        });

        return c.json({ job }, 200);
      })
      .post("/:jobId/cancel", validateWorkspaceJobParams, async (c) => {
        if (!isJobMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const cancelled = await cancelNativeJob({
          organizationId: c.var.auth.organization.localOrganizationId,
          jobId: params.jobId,
          actorUserId: c.var.auth.user.localUserId,
          accessWhere: await buildAccessibleJobsWhere(c.var.auth),
        });

        if (isErr(cancelled)) {
          return cancelled.error.code === "job_action_unavailable"
            ? conflictResponse(c, "job_action_unavailable", "Job action is not available")
            : notFoundResponse(c, "job_not_found", "Job not found");
        }

        const [job] = await db
          .select(jobWithProjectSelect)
          .from(schema.jobs)
          .leftJoin(
            schema.translationJobDetails,
            eq(schema.translationJobDetails.jobId, schema.jobs.id),
          )
          .leftJoin(schema.reviewJobDetails, eq(schema.reviewJobDetails.jobId, schema.jobs.id))
          .leftJoin(schema.syncJobDetails, eq(schema.syncJobDetails.jobId, schema.jobs.id))
          .leftJoin(
            schema.assetManagementJobDetails,
            eq(schema.assetManagementJobDetails.jobId, schema.jobs.id),
          )
          .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
          .leftJoin(
            schema.projects,
            and(
              eq(schema.projects.id, schema.jobs.projectId),
              eq(schema.projects.organizationId, schema.jobs.organizationId),
            ),
          )
          .where(and(eq(schema.jobs.id, params.jobId), await buildAccessibleJobsWhere(c.var.auth)))
          .limit(1);

        return c.json({ job }, 200);
      })
      .post(
        "/:jobId/hand-out",
        validateWorkspaceJobParams,
        validateHandOutTeamTaskBody,
        async (c) => {
          // Open to vendors (`vendor-access.ts`): only a manager of the vendor team a task was given
          // to reaches it here, and only to hand it to a person in the team or back to the team.
          if (!isJobMutationAllowed(c.var.auth.membership.role)) {
            return projectForbiddenResponse(c);
          }
          const params = c.req.valid("param");
          const body = c.req.valid("json");
          const organizationId = c.var.auth.organization.localOrganizationId;
          const result = await handOutTeamTask({
            organizationId,
            jobId: params.jobId,
            managerUserId: c.var.auth.user.localUserId,
            ownerUserId: body.ownerUserId,
          });
          if (isErr(result)) {
            switch (result.error.code) {
              case "job_not_found":
                return notFoundResponse(c, "job_not_found", "Job not found");
              case "assignee_not_assignable":
                return badRequestResponse(c, result.error.code, result.error.message);
              default:
                return assertNever(result.error);
            }
          }

          if (result.value.changed) {
            await enqueueJobUpdatedActivity({
              actorCredentialId: null,
              actorKind: "user",
              actorUserId: c.var.auth.user.localUserId,
              changedFields: ["owner"],
              jobId: result.value.id,
              kind: "proofread",
              organizationId,
              projectId: result.value.projectId,
            });
          }

          return c.json(
            { job: { id: result.value.id, ownerUserId: result.value.ownerUserId } },
            200,
          );
        },
      )
      .post("/:jobId/claim", validateWorkspaceJobParams, async (c) => {
        // Open to vendors (`vendor-access.ts`): anyone eligible in a task's audience may claim it
        // (`task-audience.ts`), whatever team its project is in.
        if (!isJobMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const params = c.req.valid("param");
        const organizationId = c.var.auth.organization.localOrganizationId;
        const userId = c.var.auth.user.localUserId;
        const result = await claimTask({ organizationId, jobId: params.jobId, userId });
        if (isErr(result)) {
          switch (result.error.code) {
            case "job_not_found":
              return notFoundResponse(c, "job_not_found", "Job not found");
            case "job_action_unavailable":
              return conflictResponse(c, "job_action_unavailable", "This task cannot be claimed");
            case "task_already_claimed":
              return conflictResponse(c, "task_already_claimed", "Someone else claimed this task");
            case "not_in_task_audience":
              return forbiddenResponse(
                c,
                "not_in_task_audience",
                "You are not one of the people this task was given to",
              );
            default:
              return assertNever(result.error);
          }
        }
        await enqueueTaskClaimActivity({
          action: "claimed",
          actorCredentialId: null,
          actorKind: "user",
          actorUserId: userId,
          jobId: result.value.id,
          kind: result.value.kind,
          organizationId,
          projectId: result.value.projectId,
          taskStep: taskStepOfJob({ ...result.value, assigneeType: "user" }),
        });
        return c.json({ job: { id: result.value.id, ownerUserId: result.value.ownerUserId } }, 200);
      })
      .post("/:jobId/release", validateWorkspaceJobParams, async (c) => {
        // Open to vendors: only the owner gives a task back to its audience.
        if (!isJobMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const params = c.req.valid("param");
        const organizationId = c.var.auth.organization.localOrganizationId;
        const userId = c.var.auth.user.localUserId;
        const result = await releaseTaskAndReassign({
          organizationId,
          jobId: params.jobId,
          userId,
        });
        if (isErr(result)) {
          switch (result.error.code) {
            case "job_not_found":
              return notFoundResponse(c, "job_not_found", "Job not found");
            case "job_action_unavailable":
              return conflictResponse(c, "job_action_unavailable", "This task cannot be released");
            default:
              return assertNever(result.error);
          }
        }
        await enqueueTaskClaimActivity({
          action: "released",
          actorCredentialId: null,
          actorKind: "user",
          actorUserId: userId,
          jobId: result.value.id,
          kind: result.value.kind,
          organizationId,
          projectId: result.value.projectId,
          taskStep: taskStepOfJob({ ...result.value, assigneeType: "user" }),
        });
        return c.json(
          { job: { id: result.value.id, ownerUserId: result.value.nextOwnerUserId } },
          200,
        );
      })
      .put("/:jobId/audience", validateWorkspaceJobParams, validateTaskAudienceBody, async (c) => {
        if (!isJobMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const organizationId = c.var.auth.organization.localOrganizationId;
        const result = await setTaskAudience({
          organizationId,
          jobId: params.jobId,
          accessWhere: await buildAccessibleJobsWhere(c.var.auth),
          mode: body.mode,
          strategy: body.strategy,
          entries: body.assignees,
          claimWithinHours: body.claimWithinHours,
          actorUserId: c.var.auth.user.localUserId,
        });
        if (isErr(result)) {
          switch (result.error.code) {
            case "job_not_found":
              return notFoundResponse(c, "job_not_found", "Job not found");
            case "job_action_unavailable":
              return conflictResponse(
                c,
                "job_action_unavailable",
                "Only an open or waiting task for people can be given to several people",
              );
            case "invalid_task_audience":
              return badRequestResponse(c, result.error.code, result.error.message);
            default:
              return assertNever(result.error);
          }
        }
        await enqueueJobUpdatedActivity({
          actorCredentialId: null,
          actorKind: "user",
          actorUserId: c.var.auth.user.localUserId,
          changedFields: ["audience"],
          jobId: result.value.id,
          kind: result.value.kind,
          organizationId,
          projectId: result.value.projectId,
          taskStep: taskStepOfJob({ ...result.value, assigneeType: "user" }),
          assignment: taskAssignmentSummary({ mode: body.mode, entries: result.value.entries }),
        });
        let ownerUserId = result.value.ownerUserId;
        if (body.mode === "auto" && !ownerUserId) {
          const outcome = await autoAssignTask({ organizationId, jobId: result.value.id });
          if (outcome.kind === "assigned") ownerUserId = outcome.ownerUserId;
        }
        return c.json({ job: { id: result.value.id, ownerUserId } }, 200);
      })
      .post(
        "/:jobId/mark-done",
        validateWorkspaceJobParams,
        validator("query", (value): { acknowledgeOpenQueries?: "true" } =>
          value.acknowledgeOpenQueries === "true" ? { acknowledgeOpenQueries: "true" } : {},
        ),
        async (c) => {
          // Open to vendors (`vendor-access.ts`): a vendor finishes only an open task they own, and
          // only if their role works on jobs, as for anyone.
          const isVendor = isInVendorTeam(c.var.auth);
          if (!isJobMutationAllowed(c.var.auth.membership.role)) {
            return projectForbiddenResponse(c);
          }

          const params = c.req.valid("param");
          const organizationId = c.var.auth.organization.localOrganizationId;
          // The owner of an open task may finish it whatever team its project is in.
          const ownTask = ownedFileTaskWhere({
            organizationId,
            userId: c.var.auth.user.localUserId,
          });
          const done = await markTaskDone({
            organizationId,
            jobId: params.jobId,
            actorUserId: c.var.auth.user.localUserId,
            actorMayFinishAnyTask:
              !isVendor && hasCapability(c.var.auth.membership.role, "reviews:approve"),
            accessWhere: isVendor
              ? ownTask
              : or(await buildAccessibleJobsWhere(c.var.auth), ownTask),
            activityActor: {
              actorCredentialId: null,
              actorKind: "user",
              actorUserId: c.var.auth.user.localUserId,
            },
            acknowledgeOpenQueries: c.req.valid("query").acknowledgeOpenQueries === "true",
          });

          if (isErr(done)) {
            switch (done.error.code) {
              case "job_action_unavailable":
                return conflictResponse(c, "job_action_unavailable", "Job action is not available");
              case "not_task_assignee":
                return projectForbiddenResponse(c);
              case "job_not_found":
                return notFoundResponse(c, "job_not_found", "Job not found");
              case "qa_must_fix_findings":
                return conflictResponse(
                  c,
                  "qa_must_fix_findings",
                  "Fix the open must-fix QA findings before marking this task done",
                  { count: done.error.count },
                );
              case "open_queries":
                return conflictResponse(
                  c,
                  "open_queries",
                  "Open queries remain on this task's languages",
                  { count: done.error.count },
                );
              default:
                return assertNever(done.error);
            }
          }

          const [job] = await db
            .select(jobWithProjectSelect)
            .from(schema.jobs)
            .leftJoin(
              schema.translationJobDetails,
              eq(schema.translationJobDetails.jobId, schema.jobs.id),
            )
            .leftJoin(schema.reviewJobDetails, eq(schema.reviewJobDetails.jobId, schema.jobs.id))
            .leftJoin(schema.syncJobDetails, eq(schema.syncJobDetails.jobId, schema.jobs.id))
            .leftJoin(
              schema.assetManagementJobDetails,
              eq(schema.assetManagementJobDetails.jobId, schema.jobs.id),
            )
            .leftJoin(
              schema.externalJobDetails,
              eq(schema.externalJobDetails.jobId, schema.jobs.id),
            )
            .leftJoin(
              schema.projects,
              and(
                eq(schema.projects.id, schema.jobs.projectId),
                eq(schema.projects.organizationId, schema.jobs.organizationId),
              ),
            )
            // The update above was the access check; a finished task is no longer its owner's to open.
            .where(
              and(eq(schema.jobs.id, params.jobId), eq(schema.jobs.organizationId, organizationId)),
            )
            .limit(1);

          // A vendor's finished task is no longer theirs: the reply says it is done and leaves out
          // who made the job, how it ran and what its creator stored with it.
          if (isVendor && job) {
            return c.json(
              {
                job: {
                  ...job,
                  createdByUserId: null,
                  inputPayload: {},
                  outcomePayload: null,
                  lastError: null,
                  workflowRunId: null,
                  interactionId: null,
                  contextSnapshot: null,
                  reviewCriteria: null,
                  reviewConfig: null,
                },
              },
              200,
            );
          }

          return c.json({ job }, 200);
        },
      )
  );
}
