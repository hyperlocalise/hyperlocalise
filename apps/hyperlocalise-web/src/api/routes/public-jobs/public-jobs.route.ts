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
  differentReviewerColumns,
  earlierOwnerUserIds,
} from "@/lib/projects/jobs/different-reviewer";
import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";

import {
  publicApiActivityActor,
  requireApiKeyPermission,
  storedOrganizationApiKeyId,
  type ApiKeyAuthVariables,
} from "@/api/auth/api-key";
import { publicApiAuthMiddleware } from "@/api/auth/workos-agent";
import type { ApiAuthContext } from "@/api/auth/workos";
import {
  isJobMutationAllowed,
  isPretranslationApprovalOverrideAllowed,
} from "@/api/auth/capability-guards";
import { hasCapability } from "@/api/auth/policy";
import {
  buildAccessibleJobsWhere,
  getAccessibleProjectIds,
  hasOrganizationWideProjectAccess,
} from "@/api/auth/team-access";
import {
  badRequestResponse,
  conflictResponse,
  forbiddenResponse,
  notFoundResponse,
} from "@/api/response.schema";
import { invalidPublicBodyResponse } from "@/api/unknown-fields";
import { rejectIfAiFeaturesUnavailable } from "@/api/billing/ai-features-response";
import { db, schema } from "@/lib/database/client";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";
import {
  formatUsageControlError,
  reserveUsageEvent,
  usageFeatureIds,
} from "@/lib/billing/usage-control";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import { overrideApprovesExactMatches } from "@/lib/projects/pretranslation-policy";
import { pretranslationApprovalForbiddenResponse } from "@/api/routes/project/project.shared";
import {
  insertKeyJobKeys,
  KeyJobSelectionFailure,
  keyJobInputPayload,
  keyJobSelectionMessages,
} from "@/lib/projects/jobs/key-job";
import {
  ensureRepositorySourceFileVersionForStoredFile,
  getStoredFileForJobScope,
} from "@/lib/file-storage/records";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { isErr } from "@/lib/primitives/result/results";
import { autoAssignTask, releaseTaskAndReassign } from "@/lib/projects/jobs/auto-assign-task";
import { refuseVendorOwnerUnlessFileTask } from "@/lib/projects/jobs/job-owner";
import {
  claimTask,
  replaceTaskAudience,
  type TaskAudienceEntryInput,
  validateTaskAudience,
} from "@/lib/projects/jobs/task-audience";
import { markTaskDone } from "@/lib/projects/jobs/mark-task-done";
import { taskStepOfJob } from "@/lib/projects/jobs/person-task";
import {
  refuseTaskSharingStrings,
  StringsInActiveTaskFailure,
} from "@/lib/projects/jobs/task-overlap";
import { statusForTaskAfter } from "@/lib/projects/jobs/waiting-task";
import { restartTaskAnalysis } from "@/lib/reporting/task-analysis-restart";
import { startTaskAnalysis } from "@/lib/reporting/task-analysis-start";
import {
  enqueueJobCreatedActivity,
  enqueueJobFailedActivity,
  enqueueTaskClaimActivity,
  taskAssignmentSummary,
} from "@/lib/activity-log/job-automation-events";
import {
  assertOrganizationCanEnqueueTranslationJobInTransaction,
  OrganizationJobBudgetExceededError,
} from "@/lib/security/organization-operation-budget";
import { inferSupportedFileTranslationFileFormat } from "@/lib/translation/file-formats";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";

import {
  canAccessStoredFileWithProjectScope,
  type ApiKeyProjectAccessScope,
} from "./public-jobs.access";
import {
  createPublicJobBodySchema,
  hashPublicJobRequest,
  jobIdParamsSchema,
  publicJobIdempotencyKeySchema,
  type CreatePublicJobBody,
  type PublicTaskAssignee,
  type PublicTaskStep,
} from "./public-jobs.schema";
import {
  sourceFileNotFoundResponse,
  unsupportedSourceFileFormatResponse,
  sourceFileFormatMismatchResponse,
  jobQueueUnavailableResponse,
  projectNotFoundResponse,
  ownerNotFoundResponse,
  invalidIdempotencyKeyResponse,
  idempotencyKeyReusedResponse,
  publicJobQueueUnavailableError,
} from "./public-jobs.shared";

const validateCreateJobBody = validator("json", (value, c) => {
  const parsed = createPublicJobBodySchema.safeParse(value);
  if (!parsed.success) {
    return invalidPublicBodyResponse(c, "invalid_job_payload", parsed.error, "Invalid job payload");
  }
  return parsed.data;
});

type CreatePublicJobRoutesOptions = {
  jobQueue?: JobQueue<TranslationJobEventData>;
};

async function resolveApiKeyProjectAccessScope(
  teamAccess: ApiAuthContext,
): Promise<ApiKeyProjectAccessScope> {
  const organizationId = teamAccess.organization.localOrganizationId;
  return {
    organizationId,
    accessibleProjectIds: hasOrganizationWideProjectAccess(teamAccess)
      ? null
      : await getAccessibleProjectIds(teamAccess),
  };
}

async function getProjectForAccessScope(scope: ApiKeyProjectAccessScope, projectId: string) {
  if (scope.accessibleProjectIds && !scope.accessibleProjectIds.includes(projectId)) {
    return null;
  }

  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.organizationId, scope.organizationId),
      ),
    )
    .limit(1);

  return project ?? null;
}

/** Thrown inside the create transaction when another request already holds the idempotency key. */
class PublicJobIdempotencyConflictError extends Error {}

/** Thrown inside the create transaction when `after` names no job of the project. */
class AfterJobNotFoundError extends Error {}

const TASK_STEP_STORED: Record<PublicTaskStep, { step: string; titlePrefix: string }> = {
  post_edit: { step: "edit", titlePrefix: "Post-edit" },
  proofread: { step: "proofread", titlePrefix: "Proofread" },
};

/** A file job's stored input. A task for a person carries its step as an Assign task step does. */
function fileJobInputPayload({
  step,
  after: _after,
  differentReviewer: _differentReviewer,
  ...input
}: Extract<CreatePublicJobBody, { type: "file" }>["fileInput"]) {
  return step
    ? { ...input, metadata: { ...input.metadata, workflowTaskStep: TASK_STEP_STORED[step].step } }
    : input;
}

type PublicJobIdempotency = { key: string; requestHash: string };

type ReplayedPublicJob = {
  id: string;
  type: "string" | "file" | "keys";
  status: string;
  lastError: string | null;
  outcomeKind: string | null;
};

function publicJobCreateResult(job: {
  id: string;
  type: "string" | "file" | "keys";
  status: string;
}) {
  return { id: job.id, type: job.type, status: job.status };
}

function isRecoverableQueueFailure(job: ReplayedPublicJob) {
  return (
    job.status === "failed" &&
    job.lastError === publicJobQueueUnavailableError &&
    job.outcomeKind == null
  );
}

/**
 * The job an earlier request with this idempotency key created: `replayed` when the body matches,
 * `reused` when the key came with a different body, null when the key is new.
 */
async function findIdempotentPublicJob(organizationId: string, idempotency: PublicJobIdempotency) {
  const [existing] = await db
    .select({
      requestHash: schema.publicJobIdempotencyKeys.requestHash,
      id: schema.jobs.id,
      status: schema.jobs.status,
      type: schema.translationJobDetails.type,
      lastError: schema.jobs.lastError,
      outcomeKind: schema.translationJobDetails.outcomeKind,
    })
    .from(schema.publicJobIdempotencyKeys)
    .innerJoin(schema.jobs, eq(schema.jobs.id, schema.publicJobIdempotencyKeys.jobId))
    .innerJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(
      and(
        eq(schema.publicJobIdempotencyKeys.organizationId, organizationId),
        eq(schema.publicJobIdempotencyKeys.key, idempotency.key),
      ),
    )
    .limit(1);

  if (!existing) {
    return null;
  }
  if (existing.requestHash !== idempotency.requestHash) {
    return { kind: "reused" as const };
  }
  return {
    kind: "replayed" as const,
    job: {
      id: existing.id,
      type: existing.type,
      status: existing.status,
      lastError: existing.lastError,
      outcomeKind: existing.outcomeKind,
    },
  };
}

/** Claims a failed create-time enqueue so only one retry re-queues the job. */
async function reclaimPublicJobAfterQueueFailure(jobId: string) {
  const [updated] = await updateJobs(db, {
    set: {
      status: "queued",
      lastError: null,
    },
    where: and(
      eq(schema.jobs.id, jobId),
      eq(schema.jobs.status, "failed"),
      eq(schema.jobs.lastError, publicJobQueueUnavailableError),
    ),
    returning: { id: schema.jobs.id },
  });
  return updated ?? null;
}

/**
 * The project's own spelling of a locale it accepted without regard to case, so a task's
 * languages match its translations exactly, as tasks made in the app do.
 */
function projectLocaleSpelling(projectLocales: string[], locale: string) {
  const canonical = canonicalizeLocale(locale) ?? locale;
  return (
    projectLocales.find((entry) => entry.toLowerCase() === canonical.toLowerCase()) ?? canonical
  );
}

/**
 * The audience entries a client names, people by email. Null when an email is not a workspace
 * member, answered as an unknown owner is.
 */
async function resolvePublicTaskAssignees(
  organizationId: string,
  assignees: PublicTaskAssignee[],
): Promise<TaskAudienceEntryInput[] | null> {
  const entries: TaskAudienceEntryInput[] = [];
  for (const assignee of assignees) {
    if ("teamId" in assignee) {
      entries.push({ kind: "team", teamId: assignee.teamId, roles: assignee.roles ?? null });
      continue;
    }
    const member = await findPublicJobOwner(organizationId, assignee.email);
    if (!member) {
      return null;
    }
    entries.push({ kind: "user", userId: member.id, roles: assignee.roles ?? null });
  }
  return entries;
}

/** Finds the workspace member a client names as the job's owner, matching email without case. */
async function findPublicJobOwner(organizationId: string, email: string) {
  const [owner] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .innerJoin(
      schema.organizationMemberships,
      eq(schema.organizationMemberships.userId, schema.users.id),
    )
    .where(
      and(
        sql`lower(${schema.users.email}) = lower(${email})`,
        eq(schema.organizationMemberships.organizationId, organizationId),
      ),
    )
    .limit(1);
  return owner ?? null;
}

export function createPublicJobRoutes(options: CreatePublicJobRoutesOptions = {}) {
  async function enqueueCreatedPublicJob(input: {
    actor: ReturnType<typeof publicApiActivityActor>;
    jobId: string;
    kind: string;
    organizationId: string;
    projectId: string;
    type: Exclude<CreatePublicJobBody["type"], "keys">;
  }) {
    if (!options.jobQueue) {
      return true;
    }
    try {
      await options.jobQueue.enqueue({
        kind: "translation",
        jobId: input.jobId,
        projectId: input.projectId,
        type: input.type,
      });
      return true;
    } catch {
      await updateJobs(db, {
        set: {
          status: "failed",
          lastError: publicJobQueueUnavailableError,
        },
        where: eq(schema.jobs.id, input.jobId),
      });

      await enqueueJobFailedActivity({
        ...input.actor,
        errorCode: "queue_unavailable",
        jobId: input.jobId,
        kind: input.kind,
        organizationId: input.organizationId,
        projectId: input.projectId,
        status: "failed",
      });
      return false;
    }
  }

  async function replayIdempotentPublicJob(
    c: Context<{ Variables: ApiKeyAuthVariables }>,
    earlier: ReplayedPublicJob,
    payload: CreatePublicJobBody,
    organizationId: string,
    idempotency: PublicJobIdempotency,
  ) {
    if (payload.type !== "keys" && isRecoverableQueueFailure(earlier)) {
      const claimed = await reclaimPublicJobAfterQueueFailure(earlier.id);
      if (claimed) {
        const enqueued = await enqueueCreatedPublicJob({
          actor: publicApiActivityActor(c.var.auth),
          jobId: earlier.id,
          kind: "translation",
          organizationId,
          projectId: payload.projectId,
          type: payload.type,
        });
        if (!enqueued) {
          return jobQueueUnavailableResponse(c);
        }
        c.header("Idempotent-Replayed", "true");
        return c.json(
          { job: publicJobCreateResult({ id: earlier.id, type: earlier.type, status: "queued" }) },
          200,
        );
      }
      const current = await findIdempotentPublicJob(organizationId, idempotency);
      if (current?.kind === "replayed") {
        c.header("Idempotent-Replayed", "true");
        return c.json({ job: publicJobCreateResult(current.job) }, 200);
      }
    }

    c.header("Idempotent-Replayed", "true");
    return c.json({ job: publicJobCreateResult(earlier) }, 200);
  }

  return new Hono<{ Variables: ApiKeyAuthVariables }>()
    .use("*", publicApiAuthMiddleware)
    .post(
      "/",
      requireApiKeyPermission("jobs:write"),
      bodyLimit({
        maxSize: 1024 * 1024, // 1MB
        onError: (c) => c.json({ error: "payload_too_large" }, 413),
      }),
      validateCreateJobBody,
      async (c) => {
        const payload = c.req.valid("json");
        const organizationId = c.var.auth.organization.localOrganizationId;

        let idempotency: PublicJobIdempotency | null = null;
        const idempotencyKeyHeader = c.req.header("idempotency-key");
        if (idempotencyKeyHeader !== undefined) {
          const parsedKey = publicJobIdempotencyKeySchema.safeParse(idempotencyKeyHeader);
          if (!parsedKey.success) {
            return invalidIdempotencyKeyResponse(c);
          }
          idempotency = { key: parsedKey.data, requestHash: hashPublicJobRequest(payload) };
        }
        if (
          payload.type === "file" &&
          overrideApprovesExactMatches(payload.fileInput.pretranslation) &&
          !isPretranslationApprovalOverrideAllowed(
            c.var.auth.teamAccess.organization.membership.role,
          )
        ) {
          return pretranslationApprovalForbiddenResponse(c);
        }
        const projectAccessScope = await resolveApiKeyProjectAccessScope(c.var.auth.teamAccess);

        const project = await getProjectForAccessScope(projectAccessScope, payload.projectId);

        if (!project) {
          return projectNotFoundResponse(c);
        }
        if (payload.type === "keys" && project.source !== "native") {
          return c.json(
            {
              error: "project_not_native",
              message: "Tasks made of strings are for native projects",
            },
            409,
          );
        }

        // A matching body names the same project, so the access check above covers a replay too.
        if (idempotency) {
          const earlier = await findIdempotentPublicJob(organizationId, idempotency);
          if (earlier?.kind === "reused") {
            return idempotencyKeyReusedResponse(c);
          }
          if (earlier?.kind === "replayed") {
            return replayIdempotentPublicJob(c, earlier.job, payload, organizationId, idempotency);
          }
        }

        const baseInputPayload =
          payload.type === "string"
            ? payload.stringInput
            : payload.type === "file"
              ? fileJobInputPayload(payload.fileInput)
              : keyJobInputPayload({
                  ...payload.keysInput,
                  sourceLocale: projectLocaleSpelling(
                    project.sourceLocale ? [project.sourceLocale] : [],
                    payload.keysInput.sourceLocale,
                  ),
                  targetLocales: payload.keysInput.targetLocales.map((locale) =>
                    projectLocaleSpelling(project.targetLocales, locale),
                  ),
                });
        // A key job, or a file job with a step, is a task for people: no AI call, no usage, and
        // never started.
        const isKeyJob = payload.type === "keys";
        const taskStep = payload.type === "file" ? payload.fileInput.step : undefined;
        const isPersonTask = isKeyJob || taskStep !== undefined;
        const title = payload.title?.trim();
        const description = payload.description?.trim();
        // Title and description live in metadata, where the in-app job editor keeps them.
        let inputPayload =
          title || description
            ? {
                ...baseInputPayload,
                metadata: {
                  ...baseInputPayload.metadata,
                  ...(title ? { title } : {}),
                  ...(description ? { description } : {}),
                },
              }
            : baseInputPayload;

        const localeValidation = validateJobLocalesAgainstProject(project, {
          sourceLocale: inputPayload.sourceLocale,
          targetLocales: inputPayload.targetLocales,
        });
        if (isErr(localeValidation)) {
          return badRequestResponse(c, localeValidation.error.code, localeValidation.error.message);
        }

        const aiFeaturesDenied = isPersonTask
          ? null
          : await rejectIfAiFeaturesUnavailable(c, organizationId);
        if (aiFeaturesDenied) {
          return aiFeaturesDenied;
        }

        if (payload.assignment && !payload.assignees) {
          return badRequestResponse(
            c,
            "invalid_job_assignees",
            "Name the assignees to give the task to",
          );
        }
        let audience: TaskAudienceEntryInput[] | null = null;
        if (payload.assignees) {
          if (payload.ownerEmail) {
            return badRequestResponse(
              c,
              "invalid_job_assignees",
              "Give the task an owner or assignees, not both",
            );
          }
          if (!(payload.type === "file" && taskStep !== undefined)) {
            return badRequestResponse(
              c,
              "invalid_job_assignees",
              "Only a file task with a step can be given to several people",
            );
          }
          const resolved = await resolvePublicTaskAssignees(organizationId, payload.assignees);
          if (!resolved) {
            return ownerNotFoundResponse(c);
          }
          const validated = await validateTaskAudience({ organizationId, entries: resolved });
          if (isErr(validated)) {
            return badRequestResponse(c, validated.error.code, validated.error.message);
          }
          audience = validated.value;
        }
        const assignmentMode = payload.assignment?.mode ?? "claim";

        let ownerUserId: string | null = null;
        if (payload.ownerEmail) {
          const owner = await findPublicJobOwner(organizationId, payload.ownerEmail);
          if (!owner) {
            return ownerNotFoundResponse(c);
          }
          const vendorAllowed = await refuseVendorOwnerUnlessFileTask({
            organizationId,
            ownerUserId: owner.id,
            fileTask: payload.type === "file" && taskStep !== undefined,
          });
          if (isErr(vendorAllowed)) {
            return badRequestResponse(c, vendorAllowed.error.code, vendorAllowed.error.message);
          }
          ownerUserId = owner.id;
        }

        // A named owner who did an earlier step would review their own work.
        if (ownerUserId && payload.type === "file" && payload.fileInput.after) {
          const earlierOwners = await earlierOwnerUserIds(db, {
            organizationId,
            afterJobId: payload.fileInput.after,
            differentReviewer: payload.fileInput.differentReviewer,
          });
          if (earlierOwners.includes(ownerUserId)) {
            return badRequestResponse(
              c,
              "assignee_same_as_previous_review",
              "The owner owns an earlier task this one comes after. Choose someone else.",
            );
          }
        }

        if (payload.type === "file") {
          const sourceFile = await getStoredFileForJobScope({
            organizationId,
            projectId: payload.projectId,
            fileId: payload.fileInput.sourceFileId,
          });

          if (
            !sourceFile ||
            !canAccessStoredFileWithProjectScope(c.var.auth.teamAccess, projectAccessScope, {
              organizationId: sourceFile.organizationId,
              projectId: sourceFile.projectId,
              createdByUserId: sourceFile.createdByUserId,
            })
          ) {
            return sourceFileNotFoundResponse(c);
          }

          const inferredFileFormat = inferSupportedFileTranslationFileFormat(sourceFile.filename);
          if (!inferredFileFormat) {
            return unsupportedSourceFileFormatResponse(c);
          }

          if (inferredFileFormat !== payload.fileInput.fileFormat) {
            return sourceFileFormatMismatchResponse(c, inferredFileFormat);
          }

          if (taskStep && !title) {
            // As an Assign task step names its tasks, so two steps on one file can be told apart.
            inputPayload = {
              ...inputPayload,
              metadata: {
                ...inputPayload.metadata,
                title: `${TASK_STEP_STORED[taskStep].titlePrefix}: ${sourceFile.filename}`,
              },
            };
          }
        }

        const jobId = `job_${randomUUID()}`;
        let job;
        try {
          [job] = await db.transaction(async (tx) => {
            const jobBudget = await assertOrganizationCanEnqueueTranslationJobInTransaction(
              tx,
              organizationId,
              { isPersonTask },
            );
            if (isErr(jobBudget)) {
              throw new OrganizationJobBudgetExceededError(jobBudget.error);
            }

            const sourceFileVersion =
              payload.type === "file"
                ? await ensureRepositorySourceFileVersionForStoredFile({
                    db: tx,
                    organizationId,
                    projectId: payload.projectId,
                    fileId: payload.fileInput.sourceFileId,
                    branchName: payload.fileInput.branch,
                  })
                : null;

            // A task that comes after an unfinished job starts as waiting (`queued`).
            const afterJobId = payload.type === "file" ? payload.fileInput.after : undefined;
            const taskStatus = afterJobId
              ? await statusForTaskAfter(tx, {
                  organizationId,
                  projectId: payload.projectId,
                  afterJobId,
                })
              : "waiting_for_review";
            if (!taskStatus) {
              throw new AfterJobNotFoundError();
            }

            const [createdJob] = await insertJobs(tx, {
              values: {
                id: jobId,
                organizationId,
                projectId: payload.projectId,
                kind: isPersonTask ? "proofread" : "translation",
                status: isPersonTask ? taskStatus : "queued",
                inputPayload,
                apiKeyId: storedOrganizationApiKeyId(c.var.auth),
                ownerUserId,
                assigneeType: ownerUserId ? "user" : null,
                dueAt: payload.dueAt ? new Date(payload.dueAt) : null,
                afterJobId: afterJobId ?? null,
                ...differentReviewerColumns(
                  payload.type === "file" ? payload.fileInput.differentReviewer : undefined,
                  afterJobId,
                ),
                ...(audience
                  ? {
                      assignmentMode,
                      autoStrategy:
                        assignmentMode === "auto"
                          ? (payload.assignment?.strategy ?? "least_busy")
                          : null,
                      claimWithinHours: payload.assignment?.claimWithinHours ?? null,
                    }
                  : {}),
              },
              returning: "all",
            });
            if (audience) {
              await replaceTaskAudience(tx, { organizationId, jobId, entries: audience });
            }

            if (idempotency) {
              // A concurrent request with the same key waits here until the first commits, then
              // finds the key taken and rolls back its own job.
              const [claimed] = await tx
                .insert(schema.publicJobIdempotencyKeys)
                .values({
                  organizationId,
                  key: idempotency.key,
                  requestHash: idempotency.requestHash,
                  jobId,
                })
                .onConflictDoNothing()
                .returning({ jobId: schema.publicJobIdempotencyKeys.jobId });
              if (!claimed) {
                throw new PublicJobIdempotencyConflictError();
              }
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
                organizationId,
                projectId: payload.projectId,
                jobId,
                selection: payload.keysInput,
              });
              if (isErr(linked)) {
                throw new KeyJobSelectionFailure(linked.error);
              }
            }
            // One unfinished task per string, step and language (`task-overlap.ts`).
            if (isPersonTask) {
              await refuseTaskSharingStrings(tx, {
                organizationId,
                projectId: payload.projectId,
                jobId,
              });
            }
            if (payload.type === "keys") {
              return [{ ...createdJob, type: details.type, repositorySourceFileId: null }];
            }
            const repositorySourceFileId = sourceFileVersion?.repositorySourceFileId ?? null;
            if (taskStep) {
              return [{ ...createdJob, type: details.type, repositorySourceFileId }];
            }

            const usageEventResult = await reserveUsageEvent({
              db: tx,
              organizationId,
              featureId: usageFeatureIds.translationJobs,
              operationKey: `job:${jobId}:translation_jobs`,
              source: "translation_job_create",
              jobId,
              quantity: 1,
            });
            if (isErr(usageEventResult)) {
              throw new Error(formatUsageControlError(usageEventResult.error));
            }

            return [{ ...createdJob, type: details.type, repositorySourceFileId }];
          });
        } catch (error) {
          if (error instanceof OrganizationJobBudgetExceededError) {
            return c.json(
              { error: error.budgetError.code, message: error.budgetError.message },
              429,
            );
          }
          if (error instanceof KeyJobSelectionFailure) {
            const { code } = error.selectionError;
            return badRequestResponse(c, code, keyJobSelectionMessages[code]);
          }
          if (error instanceof AfterJobNotFoundError) {
            return badRequestResponse(
              c,
              "after_job_not_found",
              "after must be a job in the same project",
            );
          }
          if (error instanceof StringsInActiveTaskFailure) {
            const failure = error.toError();
            return conflictResponse(c, failure.code, failure.message, failure.details);
          }
          if (error instanceof PublicJobIdempotencyConflictError && idempotency) {
            const earlier = await findIdempotentPublicJob(organizationId, idempotency);
            if (earlier?.kind === "replayed") {
              return replayIdempotentPublicJob(
                c,
                earlier.job,
                payload,
                organizationId,
                idempotency,
              );
            }
            return idempotencyKeyReusedResponse(c);
          }
          throw error;
        }

        await enqueueJobCreatedActivity({
          ...publicApiActivityActor(c.var.auth),
          jobId: job.id,
          kind: job.kind,
          organizationId,
          projectId: job.projectId,
          status: job.status,
          taskStep: taskStepOfJob(job),
          assignment: audience
            ? taskAssignmentSummary({ mode: assignmentMode, entries: audience })
            : null,
        });

        // An `auto` task made open is given out now; a waiting one when it opens.
        if (audience && assignmentMode === "auto" && job.status === "waiting_for_review") {
          await autoAssignTask({ organizationId, jobId: job.id });
        }

        if (payload.type === "keys") {
          // A task for people runs no agent, so Reports records its strings now, as in the app.
          await startTaskAnalysis({
            organizationId,
            projectId: payload.projectId,
            jobId: job.id,
            step: "review",
            sourceLocale: inputPayload.sourceLocale,
            targetLocales: inputPayload.targetLocales,
            repositorySourceFileId: null,
          });
          return c.json(
            { job: { id: job.id, type: payload.type, status: "waiting_for_review" } },
            201,
          );
        }

        if (taskStep) {
          // A task for people runs no agent, so Reports records its strings now, as in the app.
          if (job.repositorySourceFileId) {
            await startTaskAnalysis({
              organizationId,
              projectId: payload.projectId,
              jobId: job.id,
              step: "review",
              sourceLocale: inputPayload.sourceLocale,
              targetLocales: inputPayload.targetLocales,
              repositorySourceFileId: job.repositorySourceFileId,
            });
          }
          return c.json({ job: { id: job.id, type: payload.type, status: job.status } }, 201);
        }

        const enqueued = await enqueueCreatedPublicJob({
          actor: publicApiActivityActor(c.var.auth),
          jobId: job.id,
          kind: job.kind,
          organizationId,
          projectId: payload.projectId,
          type: payload.type,
        });
        if (!enqueued) {
          return jobQueueUnavailableResponse(c);
        }

        return c.json({ job: { id: job.id, type: payload.type, status: "queued" } }, 201);
      },
    )
    .post(
      "/:jobId/complete",
      requireApiKeyPermission("jobs:write"),
      validator("param", (value, c) => {
        const parsed = jobIdParamsSchema.safeParse(value);
        return parsed.success ? parsed.data : notFoundResponse(c, "job_not_found", "Job not found");
      }),
      async (c) => {
        const teamAccess = c.var.auth.teamAccess;
        const role = teamAccess.organization.membership.role;
        if (!isJobMutationAllowed(role)) {
          return forbiddenResponse(c);
        }
        // The same rules as Mark done in the app: reviewers and managers finish any task for
        // people, anyone else only a task assigned to them.
        const done = await markTaskDone({
          organizationId: c.var.auth.organization.localOrganizationId,
          jobId: c.req.valid("param").jobId,
          actorUserId: teamAccess.user.localUserId,
          actorMayFinishAnyTask: hasCapability(role, "reviews:approve"),
          accessWhere: await buildAccessibleJobsWhere(teamAccess),
          activityActor: publicApiActivityActor(c.var.auth),
          // API clients finish tasks as before; open queries are for people in the app to see.
          acknowledgeOpenQueries: true,
        });
        if (isErr(done)) {
          switch (done.error.code) {
            case "job_not_found":
              return notFoundResponse(c, "job_not_found", "Job not found");
            case "open_queries":
              return conflictResponse(c, "open_queries", "Open queries remain on this task", {
                count: done.error.count,
              });
            case "not_task_assignee":
              return forbiddenResponse(c);
            case "job_action_unavailable":
              return conflictResponse(
                c,
                "job_action_unavailable",
                "Only an open task for people can be completed",
              );
            case "qa_must_fix_findings":
              return conflictResponse(
                c,
                "qa_must_fix_findings",
                "Fix the open must-fix QA findings before completing this task",
                { count: done.error.count },
              );
            default:
              return assertNever(done.error);
          }
        }
        return c.json({ job: { id: done.value.id, status: "succeeded" } }, 200);
      },
    )
    .post(
      "/:jobId/claim",
      requireApiKeyPermission("jobs:write"),
      validator("param", (value, c) => {
        const parsed = jobIdParamsSchema.safeParse(value);
        return parsed.success ? parsed.data : notFoundResponse(c, "job_not_found", "Job not found");
      }),
      async (c) => {
        // The key's owner claims the task, with the same rules as Claim in the app.
        const teamAccess = c.var.auth.teamAccess;
        if (!isJobMutationAllowed(teamAccess.organization.membership.role)) {
          return forbiddenResponse(c);
        }
        const organizationId = c.var.auth.organization.localOrganizationId;
        const result = await claimTask({
          organizationId,
          jobId: c.req.valid("param").jobId,
          userId: teamAccess.user.localUserId,
        });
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
          ...publicApiActivityActor(c.var.auth),
          action: "claimed",
          jobId: result.value.id,
          kind: result.value.kind,
          organizationId,
          projectId: result.value.projectId,
          taskStep: taskStepOfJob({ ...result.value, assigneeType: "user" }),
        });
        return c.json({ job: { id: result.value.id, claimed: true } }, 200);
      },
    )
    .post(
      "/:jobId/release",
      requireApiKeyPermission("jobs:write"),
      validator("param", (value, c) => {
        const parsed = jobIdParamsSchema.safeParse(value);
        return parsed.success ? parsed.data : notFoundResponse(c, "job_not_found", "Job not found");
      }),
      async (c) => {
        // The key's owner gives back a task they hold, as Give back does in the app.
        const teamAccess = c.var.auth.teamAccess;
        if (!isJobMutationAllowed(teamAccess.organization.membership.role)) {
          return forbiddenResponse(c);
        }
        const organizationId = c.var.auth.organization.localOrganizationId;
        const result = await releaseTaskAndReassign({
          organizationId,
          jobId: c.req.valid("param").jobId,
          userId: teamAccess.user.localUserId,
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
          ...publicApiActivityActor(c.var.auth),
          action: "released",
          jobId: result.value.id,
          kind: result.value.kind,
          organizationId,
          projectId: result.value.projectId,
          taskStep: taskStepOfJob({ ...result.value, assigneeType: "user" }),
        });
        return c.json(
          { job: { id: result.value.id, claimed: result.value.nextOwnerUserId !== null } },
          200,
        );
      },
    )
    .post(
      "/:jobId/analysis",
      requireApiKeyPermission("jobs:write"),
      validator("param", (value, c) => {
        const parsed = jobIdParamsSchema.safeParse(value);
        return parsed.success ? parsed.data : notFoundResponse(c, "job_not_found", "Job not found");
      }),
      async (c) => {
        const teamAccess = c.var.auth.teamAccess;
        if (!isJobMutationAllowed(teamAccess.organization.membership.role)) {
          return forbiddenResponse(c);
        }
        // Analyses a task for people again, as when it was created. The result is read from
        // GET /v1/jobs/{jobId}/analysis on the public API service once its step is done.
        const restarted = await restartTaskAnalysis({
          organizationId: c.var.auth.organization.localOrganizationId,
          jobId: c.req.valid("param").jobId,
          accessWhere: await buildAccessibleJobsWhere(teamAccess),
        });
        if (isErr(restarted)) {
          switch (restarted.error.code) {
            case "job_not_found":
              return notFoundResponse(c, "job_not_found", "Job not found");
            case "not_a_task":
              return conflictResponse(
                c,
                "job_action_unavailable",
                "Only a task for people on a file or chosen strings can be analysed on request",
              );
            case "analysis_in_progress":
              return conflictResponse(
                c,
                "analysis_in_progress",
                "This task's analysis is still running",
              );
            default:
              return assertNever(restarted.error);
          }
        }
        return c.json({ analysis: restarted.value }, 202);
      },
    );
}
