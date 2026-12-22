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
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import {
  isJobCreateAllowed,
  isJobMutationAllowed,
  isJobProviderActionAllowed,
} from "@/api/auth/capability-guards";
import { hasCapability, isWorkspaceOperatorRole } from "@/api/auth/policy";
import { canAccessProject } from "@/api/auth/team-access";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import {
  badRequestResponse,
  conflictResponse,
  notFoundResponse,
  serviceUnavailableResponse,
} from "@/api/response.schema";
import { db, schema } from "@/lib/database/client";
import { createAgentRun, failAgentRun } from "@/lib/providers/agent-runs/agent-runs";
import {
  getJobProviderActionDefinition,
  isJobProviderActionAvailable,
} from "@/lib/providers/jobs/job-provider-actions";
import {
  parseLiveProviderMemoryId,
  parseProviderJobId,
} from "@/lib/providers/jobs/tms-provider-resource-id";
import type { ProviderAgentTranslationQueue } from "@/lib/workflow/types";
import {
  createTmsProviderLiveJobs,
  deleteTmsProviderLiveJob,
  getTmsProviderConnection,
  getTmsProviderLiveJobFileDetail,
  listTmsProviderLiveJobComments,
  listTmsProviderLiveJobFiles,
  getTmsProviderLiveJobDetail,
  getTmsProviderLiveProjectLocaleReadiness,
  updateTmsProviderLiveJobDescription,
  updateTmsProviderLiveJobFields,
  getTmsProviderLiveProject,
  listTmsProviderLiveFilesForProject,
  listTmsProviderLiveGlossariesPage,
  listTmsProviderLiveJobs,
  listTmsProviderLiveJobsForProject,
  listTmsProviderLiveProjectMembers,
  listTmsProviderLiveProjects,
  listTmsProviderLiveTranslationMemories,
} from "@/lib/providers/jobs/tms-provider-live";
import { tmsProviderLiveErrorResponse } from "@/lib/providers/jobs/tms-provider-live-error-response";
import { getCurrentUserProviderAssigneeCandidates } from "@/lib/providers/jobs/tms-provider-assignee-candidates";
import { projectIdSchema } from "@/lib/projects/identity/project-id";
import { targetLocaleLimitMessage, targetLocalesSchema } from "@/api/routes/project/job.schema";
import { memoryCapabilitiesForLiveProviderMemory } from "@/lib/memory/memory-capabilities";

const mineQuerySchema = z.object({
  mine: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  recent: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

const externalProjectIdQuerySchema = z.object({
  externalProjectId: z.string().min(1).optional(),
});

const liveGlossaryQuerySchema = z.object({
  externalProjectId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  offset: z.coerce.number().int().min(0).optional().default(0),
  orderBy: z.string().trim().min(1).max(100).optional().default("createdAt desc,name"),
  filter: z.string().trim().max(200).optional(),
});

const projectFilesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1_000).optional().default(500),
});

const localeReadinessQuerySchema = z.object({
  languageId: z.string().min(1).optional(),
});

const updateJobDescriptionBodySchema = z.object({
  description: z.string().max(2_048),
});

const updateTmsProviderJobBodySchema = z
  .object({
    title: z.string().trim().min(1).max(256).optional(),
    description: z.string().trim().max(2_048).nullable().optional(),
    assigneeExternalUserIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
    dueDate: z.string().datetime({ offset: true }).optional(),
  })
  .refine(
    (body) =>
      body.title !== undefined ||
      body.description !== undefined ||
      body.assigneeExternalUserIds !== undefined ||
      body.dueDate !== undefined,
    {
      message:
        "At least one of title, description, assigneeExternalUserIds, or dueDate is required",
    },
  );

const createTmsProviderJobAgentRunBodySchema = z.object({
  projectId: projectIdSchema,
  action: z.literal("translate_with_agent"),
});

const createTmsProviderJobsBodySchema = z.object({
  title: z.string().trim().min(1).max(256),
  targetLocales: targetLocalesSchema,
  fileIds: z.array(z.string().trim().min(1).max(128)).min(1).max(100),
  assigneeExternalUserIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
  kind: z.enum(["translation", "proofread", "review"]).optional().default("translation"),
  description: z.string().trim().max(2_048).optional(),
});

function serializeAgentRun(run: typeof schema.agentRuns.$inferSelect) {
  return {
    ...run,
    startedAt: run.startedAt?.toISOString() ?? null,
    completedAt: run.completedAt?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
  };
}

const jobFileDetailQuerySchema = z.object({
  sourcePath: z.string().min(1),
});

const validateMineQuery = validator("query", (value, c) => {
  const parsed = mineQuerySchema.safeParse(value);
  if (!parsed.success) {
    return c.json({ error: "invalid_query" }, 400);
  }

  return parsed.data;
});

const validateExternalProjectIdQuery = validator("query", (value, c) => {
  const parsed = externalProjectIdQuerySchema.safeParse(value);
  if (!parsed.success) {
    return c.json({ error: "invalid_query" }, 400);
  }

  return parsed.data;
});

const validateLiveGlossaryQuery = validator("query", (value, c) => {
  const parsed = liveGlossaryQuerySchema.safeParse(value);
  if (!parsed.success) {
    return c.json({ error: "invalid_query" }, 400);
  }

  return parsed.data;
});

const validateProjectFilesQuery = validator("query", (value, c) => {
  const parsed = projectFilesQuerySchema.safeParse(value);
  if (!parsed.success) {
    return c.json({ error: "invalid_query" }, 400);
  }

  return parsed.data;
});

const validateLocaleReadinessQuery = validator("query", (value, c) => {
  const parsed = localeReadinessQuerySchema.safeParse(value);
  if (!parsed.success) {
    return c.json({ error: "invalid_query" }, 400);
  }

  return parsed.data;
});

const validateJobFileDetailQuery = validator("query", (value, c) => {
  const parsed = jobFileDetailQuerySchema.safeParse(value);
  if (!parsed.success) {
    return c.json({ error: "invalid_query" }, 400);
  }

  return parsed.data;
});

const validateUpdateJobDescriptionBody = validator("json", (value, c) => {
  const parsed = updateJobDescriptionBodySchema.safeParse(value);
  if (!parsed.success) {
    return c.json({ error: "invalid_request_body" }, 400);
  }

  return parsed.data;
});

const validateUpdateTmsProviderJobBody = validator("json", (value, c) => {
  const parsed = updateTmsProviderJobBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(c, "invalid_job_update", "Invalid provider job update payload");
  }

  return parsed.data;
});

const validateCreateTmsProviderJobAgentRunBody = validator("json", (value, c) => {
  const parsed = createTmsProviderJobAgentRunBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(c, "invalid_request_body", "Invalid provider agent run payload");
  }

  return parsed.data;
});

const validateCreateTmsProviderJobsBody = validator("json", (value, c) => {
  const parsed = createTmsProviderJobsBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_request_body",
      targetLocaleLimitMessage(parsed.error) ?? "Invalid create job payload",
    );
  }

  return parsed.data;
});

/**
 * Crowdin uses per-user OAuth, so `jobs:write` is enough (provider enforces project access).
 * Smartling uses shared org credentials — restrict field edits to workspace operators.
 */
function canEditTmsProviderJobFields(
  auth: AuthVariables["auth"],
  providerKind: string | null | undefined,
) {
  if (providerKind === "smartling") {
    return isWorkspaceOperatorRole(auth.membership.role);
  }
  return isJobMutationAllowed(auth.membership.role);
}

type CreateTmsProviderRoutesOptions = {
  providerAgentTranslationQueue?: ProviderAgentTranslationQueue;
};

export function createTmsProviderRoutes(options: CreateTmsProviderRoutesOptions = {}) {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/connection", async (c) => {
      // Only which TMS is connected and whether it works, no secrets: anyone who may read its
      // projects needs it, or their glossaries, projects and jobs pages offer to connect one.
      if (!hasCapability(c.var.auth.membership.role, "projects:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      try {
        const connection = await getTmsProviderConnection(
          c.var.auth.organization.localOrganizationId,
        );
        if (!connection) {
          return c.json({ error: "no_active_tms_provider" }, 404);
        }

        return c.json({ connection }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/projects", async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "projects:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      try {
        const projects = await listTmsProviderLiveProjects(
          c.var.auth.organization.localOrganizationId,
          { actorUserId: c.var.auth.user.localUserId },
        );
        return c.json({ projects }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/projects/:externalProjectId", async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "projects:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      try {
        const project = await getTmsProviderLiveProject(
          c.var.auth.organization.localOrganizationId,
          c.req.param("externalProjectId"),
          { actorUserId: c.var.auth.user.localUserId },
        );
        if (!project) {
          return c.json({ error: "project_not_found" }, 404);
        }

        return c.json({ project }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/projects/:externalProjectId/jobs", validateMineQuery, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "jobs:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      const query = c.req.valid("query");

      try {
        const assigneeCandidates = query.mine
          ? await getCurrentUserProviderAssigneeCandidates(c.var.auth)
          : undefined;
        const jobs = await listTmsProviderLiveJobsForProject(
          c.var.auth.organization.localOrganizationId,
          c.req.param("externalProjectId"),
          {
            mine: query.mine,
            assigneeCandidates,
            actorUserId: c.var.auth.user.localUserId,
            orderByRecentActivity: query.recent,
          },
        );
        return c.json({ jobs }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .post("/projects/:externalProjectId/jobs", validateCreateTmsProviderJobsBody, async (c) => {
      if (!isJobCreateAllowed(c.var.auth.membership.role)) {
        return c.json({ error: "forbidden" }, 403);
      }

      const payload = c.req.valid("json");

      try {
        const jobs = await createTmsProviderLiveJobs(
          c.var.auth.organization.localOrganizationId,
          c.req.param("externalProjectId"),
          {
            title: payload.title,
            targetLocales: payload.targetLocales,
            fileIds: payload.fileIds,
            assigneeExternalUserIds: payload.assigneeExternalUserIds,
            kind: payload.kind,
            description: payload.description,
            actorUserId: c.var.auth.user.localUserId,
          },
        );
        return c.json({ jobs }, 201);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/projects/:externalProjectId/members", async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "jobs:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      try {
        const members = await listTmsProviderLiveProjectMembers(
          c.var.auth.organization.localOrganizationId,
          c.req.param("externalProjectId"),
          { actorUserId: c.var.auth.user.localUserId },
        );
        return c.json({ members }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/projects/:externalProjectId/files", validateProjectFilesQuery, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "projects:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      const query = c.req.valid("query");

      try {
        const files = await listTmsProviderLiveFilesForProject(
          c.var.auth.organization.localOrganizationId,
          c.req.param("externalProjectId"),
          { limit: query.limit, actorUserId: c.var.auth.user.localUserId },
        );
        return c.json({ files }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get(
      "/projects/:externalProjectId/locale-readiness",
      validateLocaleReadinessQuery,
      async (c) => {
        if (!hasCapability(c.var.auth.membership.role, "jobs:read")) {
          return c.json({ error: "forbidden" }, 403);
        }

        const query = c.req.valid("query");

        try {
          const localeReadiness = await getTmsProviderLiveProjectLocaleReadiness(
            c.var.auth.organization.localOrganizationId,
            c.req.param("externalProjectId"),
            {
              languageId: query.languageId,
              actorUserId: c.var.auth.user.localUserId,
            },
          );
          return c.json({ localeReadiness }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .get("/jobs", validateMineQuery, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "jobs:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      const query = c.req.valid("query");

      try {
        const assigneeCandidates = query.mine
          ? await getCurrentUserProviderAssigneeCandidates(c.var.auth)
          : undefined;
        const jobs = await listTmsProviderLiveJobs(c.var.auth.organization.localOrganizationId, {
          mine: query.mine,
          assigneeCandidates,
          actorUserId: c.var.auth.user.localUserId,
        });
        return c.json({ jobs }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/jobs/:encodedJobId", async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "jobs:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      try {
        const job = await getTmsProviderLiveJobDetail(
          c.var.auth.organization.localOrganizationId,
          c.req.param("encodedJobId"),
          { actorUserId: c.var.auth.user.localUserId },
        );
        if (!job) {
          return c.json({ error: "job_not_found" }, 404);
        }

        return c.json({ job }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/jobs/:encodedJobId/files", async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "jobs:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      try {
        const files = await listTmsProviderLiveJobFiles(
          c.var.auth.organization.localOrganizationId,
          c.req.param("encodedJobId"),
          { actorUserId: c.var.auth.user.localUserId },
        );
        if (!files) {
          return c.json({ error: "job_not_found" }, 404);
        }

        return c.json({ files }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/jobs/:encodedJobId/files/detail", validateJobFileDetailQuery, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "jobs:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      const query = c.req.valid("query");

      try {
        const file = await getTmsProviderLiveJobFileDetail(
          c.var.auth.organization.localOrganizationId,
          c.req.param("encodedJobId"),
          query.sourcePath,
          { actorUserId: c.var.auth.user.localUserId },
        );
        if (!file) {
          return c.json({ error: "file_not_found" }, 404);
        }

        return c.json({ file }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/jobs/:encodedJobId/comments", async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "jobs:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      try {
        const comments = await listTmsProviderLiveJobComments(
          c.var.auth.organization.localOrganizationId,
          c.req.param("encodedJobId"),
          { actorUserId: c.var.auth.user.localUserId },
        );
        if (!comments) {
          return c.json({ error: "job_not_found" }, 404);
        }

        return c.json({ comments }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .delete("/jobs/:encodedJobId", async (c) => {
      if (!isJobMutationAllowed(c.var.auth.membership.role)) {
        return c.json({ error: "forbidden" }, 403);
      }

      try {
        const deleted = await deleteTmsProviderLiveJob(
          c.var.auth.organization.localOrganizationId,
          c.req.param("encodedJobId"),
          c.var.auth.user.localUserId,
        );
        if (!deleted) {
          return c.json({ error: "job_not_found" }, 404);
        }

        return c.body(null, 204);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .patch("/jobs/:encodedJobId", validateUpdateTmsProviderJobBody, async (c) => {
      const encodedJobId = c.req.param("encodedJobId");
      const parsedJobId = parseProviderJobId(encodedJobId);
      if (!canEditTmsProviderJobFields(c.var.auth, parsedJobId?.providerKind)) {
        return c.json({ error: "forbidden" }, 403);
      }

      const body = c.req.valid("json");

      try {
        const job = await updateTmsProviderLiveJobFields(
          c.var.auth.organization.localOrganizationId,
          encodedJobId,
          body,
          c.var.auth.user.localUserId,
        );
        if (!job) {
          return c.json({ error: "job_not_found" }, 404);
        }

        return c.json({ job }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .patch("/jobs/:encodedJobId/description", validateUpdateJobDescriptionBody, async (c) => {
      const encodedJobId = c.req.param("encodedJobId");
      const parsedJobId = parseProviderJobId(encodedJobId);
      if (!canEditTmsProviderJobFields(c.var.auth, parsedJobId?.providerKind)) {
        return c.json({ error: "forbidden" }, 403);
      }

      const body = c.req.valid("json");

      try {
        const job = await updateTmsProviderLiveJobDescription(
          c.var.auth.organization.localOrganizationId,
          encodedJobId,
          body.description,
          c.var.auth.user.localUserId,
        );
        if (!job) {
          return c.json({ error: "job_not_found" }, 404);
        }

        return c.json({ job }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .post("/jobs/:encodedJobId/agent-runs", validateCreateTmsProviderJobAgentRunBody, async (c) => {
      const payload = c.req.valid("json");
      const encodedJobId = c.req.param("encodedJobId");

      if (!isJobProviderActionAllowed(c.var.auth.membership.role, payload.action)) {
        return c.json({ error: "forbidden" }, 403);
      }

      const organizationId = c.var.auth.organization.localOrganizationId;
      const parsedJobId = parseProviderJobId(encodedJobId);
      if (!parsedJobId) {
        return badRequestResponse(c, "invalid_encoded_job_id", "Job id is not a provider job id");
      }

      const accessibleProject = await canAccessProject(c.var.auth, payload.projectId);
      if (!accessibleProject) {
        return notFoundResponse(c, "project_not_found", "Project not found");
      }

      const [project] = await db
        .select({
          id: schema.projects.id,
          externalProjectId: schema.projects.externalProjectId,
          externalProviderKind: schema.projects.externalProviderKind,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, organizationId),
            eq(schema.projects.id, accessibleProject.id),
          ),
        )
        .limit(1);

      if (!project) {
        return notFoundResponse(c, "project_not_found", "Project not found");
      }

      if (
        project.externalProjectId &&
        project.externalProjectId !== parsedJobId.externalProjectId
      ) {
        return conflictResponse(
          c,
          "project_job_mismatch",
          "Provider job does not belong to this project",
        );
      }

      if (
        project.externalProviderKind &&
        project.externalProviderKind !== parsedJobId.providerKind
      ) {
        return conflictResponse(
          c,
          "project_provider_mismatch",
          "Provider job does not match the connected TMS for this project",
        );
      }

      if (!isJobProviderActionAvailable(parsedJobId.providerKind, payload.action)) {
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

      let job;
      try {
        job = await getTmsProviderLiveJobDetail(organizationId, encodedJobId, {
          actorUserId: c.var.auth.user.localUserId,
        });
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }

      if (!job) {
        return notFoundResponse(c, "job_not_found", "Provider job not found");
      }

      let liveFiles;
      try {
        liveFiles = await listTmsProviderLiveJobFiles(organizationId, encodedJobId, {
          actorUserId: c.var.auth.user.localUserId,
        });
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
      const sourceFiles = (liveFiles ?? []).map((file) => ({
        id: file.provider.externalResourceId,
        displayName: file.filename,
        sourcePath: file.sourcePath,
        resourceType: file.provider.resourceType,
        externalUrl: file.provider.externalUrl,
      }));

      const agentRun = await createAgentRun({
        organizationId,
        providerKind: parsedJobId.providerKind,
        externalJobId: job.externalJobId,
        externalTaskId: job.externalTaskId,
        kind: actionDefinition.agentRunKind,
        actorUserId: c.var.auth.user.localUserId,
        inputSnapshot: {
          ...actionDefinition.inputSnapshot,
          action: payload.action,
          projectId: payload.projectId,
          encodedJobId,
          providerPayload: job.externalProviderPayload,
          sourceFiles,
        },
      });

      if (!options.providerAgentTranslationQueue) {
        await failAgentRun({
          runId: agentRun.id,
          organizationId,
          outputSummary: { code: "agent_run_queue_unavailable" },
          warnings: ["agent translation queue unavailable"],
        });

        return serviceUnavailableResponse(
          c,
          "agent_run_queue_unavailable",
          "Agent translation queue is unavailable",
        );
      }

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

      return c.json({ agentRun: serializeAgentRun(agentRun) }, 201);
    })
    .get("/glossaries", validateLiveGlossaryQuery, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "glossaries:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      const query = c.req.valid("query");

      try {
        const glossaryPage = await listTmsProviderLiveGlossariesPage(
          c.var.auth.organization.localOrganizationId,
          {
            externalProjectId: query.externalProjectId,
            actorUserId: c.var.auth.user.localUserId,
            limit: query.limit,
            offset: query.offset,
            orderBy: query.orderBy,
            filter: query.filter,
          },
        );
        return c.json(
          {
            glossaries: glossaryPage.glossaries,
            pagination: {
              offset: glossaryPage.offset,
              limit: glossaryPage.limit,
              hasMore: glossaryPage.hasMore,
            },
          },
          200,
        );
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/translation-memories", validateExternalProjectIdQuery, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "memories:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      const query = c.req.valid("query");

      try {
        const translationMemories = await listTmsProviderLiveTranslationMemories(
          c.var.auth.organization.localOrganizationId,
          {
            externalProjectId: query.externalProjectId,
            actorUserId: c.var.auth.user.localUserId,
          },
        );
        return c.json(
          {
            translationMemories: translationMemories.map((memory) => ({
              ...memory,
              capabilities: parseLiveProviderMemoryId(memory.id)
                ? memoryCapabilitiesForLiveProviderMemory(
                    c.var.auth,
                    memory,
                    parseLiveProviderMemoryId(memory.id)!.providerKind,
                  ).capabilities
                : undefined,
            })),
          },
          200,
        );
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    });
}
