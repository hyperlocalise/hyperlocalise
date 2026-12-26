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
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";
import {
  isFileAwaitingSourceReview,
  SOURCE_REVIEW_PENDING_CODE,
  SOURCE_REVIEW_PENDING_FILE_MESSAGE,
} from "@/lib/projects/source-review/source-review";
import { modelSettings } from "@/lib/providers/model-preferences";
import {
  groupLocalesByPreference,
  translationModelGroupsMetadata,
  translationModelGroupsSource,
  withoutCallerTranslationModel,
} from "@/lib/translation/translation-model-choice";
import {
  differentReviewerColumns,
  earlierOwnerUserIds,
} from "@/lib/projects/jobs/different-reviewer";
import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";

import {
  isJobCreateAllowed,
  isJobMutationAllowed,
  isPretranslationApprovalOverrideAllowed,
} from "@/api/auth/capability-guards";
import {
  isJobManagementRefused,
  jobManagementWhere,
} from "@/lib/projects/jobs/job-management-access";
import { buildAccessibleJobsWhere, canAccessStoredFile } from "@/api/auth/team-access";
import { rejectIfAiFeaturesUnavailable } from "@/api/billing/ai-features-response";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import {
  isUnavailableEngine,
  machineTranslationUnavailableResponse,
} from "@/api/routes/provider-credential/provider-credential.shared";
import { validationErrorResponse } from "@/api/errors";
import {
  badRequestResponse,
  conflictResponse,
  internalErrorResponse,
  notFoundResponse,
  serviceUnavailableResponse,
} from "@/api/response.schema";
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
  keyJobKeyCountSql,
  insertKeyJobKeys,
  KeyJobSelectionFailure,
  keyJobInputPayload,
  keyJobSelectionMessages,
} from "@/lib/projects/jobs/key-job";
import { isErr } from "@/lib/primitives/result/results";
import {
  enqueueJobCreatedActivity,
  enqueueJobFailedActivity,
} from "@/lib/activity-log/job-automation-events";
import {
  enqueueJobUpdatedActivity,
  taskAssignmentSummary,
  jobUpdatedFields,
} from "@/lib/activity-log/job-automation-events";
import {
  assertOrganizationCanEnqueueTranslationJobInTransaction,
  OrganizationJobBudgetExceededError,
} from "@/lib/security/organization-operation-budget";
import { getOrganizationJobById } from "@/lib/projects/jobs/organization-job-query-service";
import { taskStepOfJob } from "@/lib/projects/jobs/person-task";
import {
  checkExcelTargetColumns,
  mergeNativeFileTranslationJobMetadata,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import { enrichJobWithSourceFileDisplay } from "@/lib/projects/jobs/enrich-jobs-with-source-file-names";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";

import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import { overrideApprovesExactMatches } from "@/lib/projects/pretranslation-policy";

import {
  projectForbiddenResponse,
  pretranslationApprovalForbiddenResponse,
  getOwnedProjectRecord,
  projectNotFoundResponse,
  scheduleProjectNotFoundDiagnostics,
} from "./project.shared";
import { resolveProviderSourceFilesForJob } from "@/lib/providers/jobs/job-provider-source-files";

import {
  createJobBodySchema,
  jobProjectParamsSchema,
  targetLocaleLimitMessage,
  updateJobBodySchema,
  workspaceJobParamsSchema,
} from "./job.schema";
import { updateNativeJob } from "@/lib/projects/jobs/update-native-job";
import { autoAssignTask } from "@/lib/projects/jobs/auto-assign-task";
import { refuseVendorOwnerUnlessFileTask } from "@/lib/projects/jobs/job-owner";
import {
  replaceTaskAudience,
  validateTaskAudience,
  type TaskAudienceEntryInput,
} from "@/lib/projects/jobs/task-audience";
import {
  refuseTaskSharingStrings,
  skipStringsInOpenTasks,
  StringsInActiveTaskFailure,
} from "@/lib/projects/jobs/task-overlap";
import { statusForTaskAfter } from "@/lib/projects/jobs/waiting-task";

type CreateJobRoutesOptions = {
  jobQueue: JobQueue<TranslationJobEventData>;
};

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

const validateProjectParams = validator("param", (value, c) => {
  const parsed = jobProjectParamsSchema.safeParse(value);

  if (!parsed.success) {
    return projectNotFoundResponse(c);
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

const validateWorkspaceJobParams = validator("param", (value, c) => {
  const parsed = workspaceJobParamsSchema.safeParse(value);

  if (!parsed.success) {
    return notFoundResponse(c, "job_not_found", "Job not found");
  }

  return parsed.data;
});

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

  const providerSourceFiles = await resolveProviderSourceFilesForJob({
    organizationId: job.organizationId as string,
    projectId: job.projectId as string,
    providerKind,
    providerPayload: (job.externalProviderPayload as Record<string, unknown> | null) ?? null,
    jobId: job.id as string,
    externalJobId: (job.externalJobId as string | null) ?? null,
    externalTaskId: (job.externalTaskId as string | null) ?? null,
    actorUserId: options?.actorUserId,
  });

  return {
    ...job,
    providerSourceFiles,
  };
}

const validateCreateJobBody = validator("json", (value, c) => {
  const parsed = createJobBodySchema.safeParse(value);

  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_job_payload",
      targetLocaleLimitMessage(parsed.error) ?? "Invalid job payload",
      parsed.error.issues,
    );
  }

  return parsed.data;
});

/** Thrown inside the create transaction when `afterJobId` names no job of the project. */
class AfterJobNotFoundError extends Error {}

export function createJobRoutes(options: CreateJobRoutesOptions) {
  return new Hono<{ Variables: AuthVariables }>().post(
    "/",
    validateProjectParams,
    validateCreateJobBody,
    async (c) => {
      if (!isJobCreateAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }

      const params = c.req.valid("param");
      const payload = c.req.valid("json");
      const pretranslation =
        payload.type === "file"
          ? payload.fileInput.pretranslation
          : payload.type === "keys"
            ? payload.keysInput.pretranslation
            : undefined;
      if (
        overrideApprovesExactMatches(pretranslation) &&
        !isPretranslationApprovalOverrideAllowed(c.var.auth.membership.role)
      ) {
        return pretranslationApprovalForbiddenResponse(c);
      }
      const project = await getOwnedProjectRecord(c.var.auth, params.projectId);

      if (!project) {
        scheduleProjectNotFoundDiagnostics({
          auth: c.var.auth,
          projectId: params.projectId,
          route: "project.jobs.create",
        });
        return projectNotFoundResponse(c);
      }

      if (await projectIsArchived(project.id)) {
        return conflictResponse(c, PROJECT_ARCHIVED_ERROR.code, PROJECT_ARCHIVED_ERROR.message);
      }

      // A model is pinned only from `payload.model` or the workspace preference, below.
      const inputPayload = withoutCallerTranslationModel(
        payload.type === "string"
          ? payload.stringInput
          : payload.type === "file"
            ? payload.fileInput
            : keyJobInputPayload(payload.keysInput, {
                taskStep:
                  payload.kind === "translation" && payload.assignToAgent !== true
                    ? "translate"
                    : undefined,
              }),
      );
      const title = payload.title?.trim();
      const description = payload.description?.trim();
      // A key job is a task for people unless AI translation is asked for.
      const jobKind =
        payload.kind === "proofread" || (payload.type === "keys" && payload.kind !== "translation")
          ? "proofread"
          : "translation";

      // A translation is the agent's only when it is given to the agent; otherwise people do it,
      // as a translate task (`create-workflow-task-job.ts`), for its owner or for nobody yet.
      if (payload.assignToAgent === true && jobKind !== "translation") {
        return badRequestResponse(
          c,
          "invalid_job_assignees",
          "A proofread task is for people, not the agent",
        );
      }
      const forAgent = jobKind === "translation" && payload.assignToAgent === true;
      const isTranslateTask = jobKind === "translation" && !forAgent;
      if (forAgent && (payload.ownerWorkosUserId || payload.assignees)) {
        return badRequestResponse(
          c,
          "invalid_job_assignees",
          "Give the translation to the agent or to people, not both",
        );
      }
      if (isTranslateTask && payload.type === "string") {
        return badRequestResponse(
          c,
          "invalid_job_payload",
          "A translate task for people is on a file or on chosen strings",
        );
      }
      if (isTranslateTask && pretranslation && Object.keys(pretranslation).length > 0) {
        return badRequestResponse(
          c,
          "invalid_pretranslation",
          "A task for people has no pre-translation",
        );
      }

      // Only a task for people can wait: Retry would start the AI on a queued translation job.
      if (payload.afterJobId && jobKind !== "proofread") {
        return badRequestResponse(
          c,
          "translate_task_cannot_wait",
          "Only a proofread task can come after another job",
        );
      }

      let enrichedInputPayload = inputPayload;
      if (title || description || (isTranslateTask && payload.type === "file")) {
        enrichedInputPayload = {
          ...inputPayload,
          metadata: {
            ...inputPayload.metadata,
            ...(title ? { title } : {}),
            ...(description ? { description } : {}),
            // A key job's step is set by keyJobInputPayload.
            ...(isTranslateTask && payload.type === "file"
              ? { workflowTaskStep: "translate" }
              : {}),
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

      if (payload.model && !forAgent)
        return badRequestResponse(
          c,
          "invalid_job_model",
          "Only agent translations can select a model.",
        );
      if (payload.model && (await isUnavailableEngine(payload.model, c.var.auth)))
        return machineTranslationUnavailableResponse(c);
      if (forAgent) {
        const { connections, engineConnections, preferences } = await modelSettings(
          c.var.auth.organization.localOrganizationId,
        );
        // A model chosen for the job is for all its languages. Otherwise each language has its own.
        const { targetLocales } = enrichedInputPayload;
        const models = payload.model
          ? [{ model: payload.model, locales: targetLocales }]
          : groupLocalesByPreference(preferences, targetLocales);
        if (
          models.some(
            ({ model }) =>
              model.source === "byok" &&
              ![...connections, ...engineConnections].some((k) => k.provider === model.provider),
          )
        )
          return badRequestResponse(
            c,
            "translation_model_key_missing",
            "Connect the provider before creating the job.",
          );
        // Pin the models and billing source at submission. Keys are resolved only at execution.
        enrichedInputPayload = {
          ...enrichedInputPayload,
          metadata: {
            ...enrichedInputPayload.metadata,
            ...translationModelGroupsMetadata(models, preferences.translation),
          },
        };
        const aiFeaturesDenied = await rejectIfAiFeaturesUnavailable(
          c,
          c.var.auth.organization.localOrganizationId,
          project.id,
          translationModelGroupsSource(models),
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
          fileTask: (jobKind === "proofread" || isTranslateTask) && payload.type === "file",
        });
        if (isErr(vendorAllowed)) {
          return badRequestResponse(c, vendorAllowed.error.code, vendorAllowed.error.message);
        }
        ownerUserId = owner.id;
      }

      // A named owner who did an earlier step would review their own work.
      if (ownerUserId && payload.afterJobId) {
        const earlierOwners = await earlierOwnerUserIds(db, {
          organizationId: c.var.auth.organization.localOrganizationId,
          afterJobId: payload.afterJobId,
          differentReviewer: payload.differentReviewer,
        });
        if (earlierOwners.includes(ownerUserId)) {
          return badRequestResponse(
            c,
            "assignee_same_as_previous_review",
            "The assignee owns an earlier task this one comes after. Choose someone else.",
          );
        }
      }

      if (payload.type === "file") {
        const sourceFile = await getStoredFileForJobScope({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          fileId: payload.fileInput.sourceFileId,
        });

        if (!sourceFile || !(await canAccessStoredFile(c.var.auth, sourceFile))) {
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

        if (jobKind === "translation") {
          if (
            !isTranslateTask &&
            (await isFileAwaitingSourceReview({
              projectId: params.projectId,
              storedFileId: payload.fileInput.sourceFileId,
              branchName: payload.fileInput.branch,
            }))
          ) {
            return conflictResponse(
              c,
              SOURCE_REVIEW_PENDING_CODE,
              SOURCE_REVIEW_PENDING_FILE_MESSAGE,
            );
          }
          const excelTargetCheck = await checkExcelTargetColumns({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: sourcePathFromFile ?? sourceFile.filename,
            branchName: payload.fileInput.branch,
            sourceLocale: payload.fileInput.sourceLocale,
            targetLocales: payload.fileInput.targetLocales,
          });
          if (!excelTargetCheck.ok) {
            return badRequestResponse(c, excelTargetCheck.code, excelTargetCheck.message);
          }
        }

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
      // A task for people runs no agent: a proofread task, or a translation people do.
      const isPersonTask = isProofreadJob || isTranslateTask;
      let job;
      let skippedStringCount = 0;
      try {
        [job] = await db.transaction(async (tx) => {
          // A proofread job is a task for people: it runs no AI, so open jobs don't hold it
          // back. The hourly rate still applies.
          const jobBudget = await assertOrganizationCanEnqueueTranslationJobInTransaction(
            tx,
            c.var.auth.organization.localOrganizationId,
            { isPersonTask },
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
              assigneeType: ownerUserId ? "user" : forAgent ? "agent" : null,
              kind: jobKind,
              status: afterStatus ?? (isPersonTask ? "waiting_for_review" : "queued"),
              inputPayload: enrichedInputPayload,
              dueAt: payload.dueAt ? new Date(payload.dueAt) : null,
              estimatedAiCostUsd: forAgent ? payload.estimatedAiCostUsd?.toFixed(9) : undefined,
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
              ...differentReviewerColumns(payload.differentReviewer, payload.afterJobId),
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
              translatesByAi: !isPersonTask,
            });
            if (isErr(linked)) {
              throw new KeyJobSelectionFailure(linked.error);
            }
          }

          // One unfinished task per string, step and language (`task-overlap.ts`).
          if (isPersonTask) {
            if (payload.type === "keys" && payload.keysInput.needing) {
              skippedStringCount = await skipStringsInOpenTasks(tx, {
                organizationId: c.var.auth.organization.localOrganizationId,
                projectId: params.projectId,
                jobId,
                targetLocales: payload.keysInput.targetLocales,
                needing: payload.keysInput.needing,
              });
            }
            await refuseTaskSharingStrings(tx, {
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              jobId,
            });
          }

          if (!isPersonTask) {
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
        if (error instanceof StringsInActiveTaskFailure) {
          const failure = error.toError();
          return conflictResponse(c, failure.code, failure.message, failure.details);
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

      // A task for people runs no agent, so Reports records its strings now, in the background:
      // a file's strings, or the strings a task made of chosen strings was given.
      if (isPersonTask && (job.repositorySourceFileId || job.type === "keys")) {
        await startTaskAnalysis({
          organizationId: job.organizationId,
          projectId: params.projectId,
          jobId: job.id,
          // Translate tasks are translation work; proofread tasks are review work.
          step: isTranslateTask ? "translation" : "review",
          sourceLocale: enrichedInputPayload.sourceLocale,
          targetLocales: enrichedInputPayload.targetLocales,
          repositorySourceFileId: job.repositorySourceFileId,
        });
      }

      if (!isPersonTask) {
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

      return c.json({ job: createdJob, skippedStringCount }, 201);
    },
  );
}

export function createWorkspaceJobRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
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
    .patch("/:jobId", validateWorkspaceJobParams, validateUpdateJobBody, async (c) => {
      if (!isJobMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }

      const params = c.req.valid("param");
      const body = c.req.valid("json");
      const accessWhere = await buildAccessibleJobsWhere(c.var.auth);
      const result = await updateNativeJob({
        organizationId: c.var.auth.organization.localOrganizationId,
        jobId: params.jobId,
        body,
        accessWhere: and(
          accessWhere,
          jobManagementWhere({
            role: c.var.auth.membership.role,
            userId: c.var.auth.user.localUserId,
          }),
        )!,
        actorUserId: c.var.auth.user.localUserId,
      });

      if (isErr(result)) {
        switch (result.error.code) {
          case "job_not_found":
            return (await isJobManagementRefused({
              role: c.var.auth.membership.role,
              jobId: params.jobId,
              accessWhere,
            }))
              ? projectForbiddenResponse(c)
              : notFoundResponse(c, "job_not_found", "Job not found");
          case "provider_job_not_updatable":
            return conflictResponse(c, result.error.code, result.error.message);
          case "owner_not_found":
          case "assignee_not_assignable":
          case "vendor_owner_not_allowed":
          case "team_not_assignable":
          case "assignee_not_in_task_audience":
          case "assignee_same_as_previous_review":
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
    });
}
