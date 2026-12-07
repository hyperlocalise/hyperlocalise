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
import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { validator } from "hono/validator";

import { isJobCreateAllowed } from "@/api/auth/capability-guards";
import { hasCapability } from "@/api/auth/policy";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { apiErrorResponse, badRequestResponse, forbiddenResponse } from "@/api/response.schema";
import { getOwnedProjectRecord } from "@/api/routes/project/project.shared";
import { isErr } from "@/lib/primitives/result/results";
import { applyJobTemplate } from "@/lib/projects/job-templates/apply-job-template";
import {
  jobTemplateApplyBodySchema,
  jobTemplateBodySchema,
  jobTemplateUpdateSchema,
} from "@/lib/projects/job-templates/job-template-types";
import {
  createJobTemplate,
  getJobTemplate,
  listJobTemplates,
  setJobTemplateArchived,
  updateJobTemplate,
} from "@/lib/projects/job-templates/job-templates-service";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";

import {
  jobTemplateErrorStatus,
  jobTemplateIdempotencyKeySchema,
  jobTemplateIdParamSchema,
} from "./job-template.schema";

type JobTemplateError = { code: string; message: string; details?: Record<string, unknown> };

export function jobTemplateErrorResponse(c: Context, error: JobTemplateError) {
  return apiErrorResponse(
    c,
    jobTemplateErrorStatus(error.code),
    error.code,
    error.message,
    error.details,
  );
}

/** Changing templates is workspace configuration, like project templates. */
const requireTemplateEditor = createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
  if (!hasCapability(c.var.auth.membership.role, "workspace:update")) {
    return forbiddenResponse(c);
  }
  await next();
});

const validateTemplateParams = validator("param", (value, c) => {
  const parsed = jobTemplateIdParamSchema.safeParse(value);
  return parsed.success ? parsed.data : badRequestResponse(c, "invalid_job_template_id");
});

function jsonValidator<T>(schema: {
  safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: unknown };
}) {
  return validator("json", (value, c) => {
    const parsed = schema.safeParse(value);
    if (parsed.success) return parsed.data;
    const error = parsed.error as { flatten?: () => unknown };
    return badRequestResponse(
      c,
      "invalid_job_template_payload",
      "Job template payload is invalid.",
      error.flatten?.(),
    );
  });
}

/**
 * Job templates for the signed-in workspace: saved chains of post-edit and proofread steps.
 * Every member reads them; those who manage the workspace change them, and anyone who can create
 * jobs applies them to a project they can open.
 */
export function createJobTemplateRoutes(options: { jobQueue: JobQueue<TranslationJobEventData> }) {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get(
      "/",
      validator("query", (value): { includeArchived?: "true" } =>
        value.includeArchived === "true" ? { includeArchived: "true" } : {},
      ),
      async (c) => {
        const query = c.req.valid("query");
        const jobTemplates = await listJobTemplates({
          organizationId: c.var.auth.organization.localOrganizationId,
          includeArchived: query.includeArchived === "true",
        });
        return c.json({ jobTemplates }, 200);
      },
    )
    .post("/", requireTemplateEditor, jsonValidator(jobTemplateBodySchema), async (c) => {
      const result = await createJobTemplate({
        organizationId: c.var.auth.organization.localOrganizationId,
        userId: c.var.auth.user.localUserId,
        body: c.req.valid("json"),
      });
      if (isErr(result)) return jobTemplateErrorResponse(c, result.error);
      return c.json({ jobTemplate: result.value }, 201);
    })
    .get("/:templateId", validateTemplateParams, async (c) => {
      const result = await getJobTemplate({
        organizationId: c.var.auth.organization.localOrganizationId,
        templateId: c.req.valid("param").templateId,
      });
      if (isErr(result)) return jobTemplateErrorResponse(c, result.error);
      return c.json({ jobTemplate: result.value }, 200);
    })
    .patch(
      "/:templateId",
      requireTemplateEditor,
      validateTemplateParams,
      jsonValidator(jobTemplateUpdateSchema),
      async (c) => {
        const { expectedRevision, ...changes } = c.req.valid("json");
        const result = await updateJobTemplate({
          organizationId: c.var.auth.organization.localOrganizationId,
          templateId: c.req.valid("param").templateId,
          userId: c.var.auth.user.localUserId,
          expectedRevision,
          changes,
        });
        if (isErr(result)) return jobTemplateErrorResponse(c, result.error);
        return c.json({ jobTemplate: result.value }, 200);
      },
    )
    .post("/:templateId/archive", requireTemplateEditor, validateTemplateParams, async (c) => {
      const result = await setJobTemplateArchived({
        organizationId: c.var.auth.organization.localOrganizationId,
        templateId: c.req.valid("param").templateId,
        userId: c.var.auth.user.localUserId,
        archived: true,
      });
      if (isErr(result)) return jobTemplateErrorResponse(c, result.error);
      return c.json({ jobTemplate: result.value }, 200);
    })
    .post("/:templateId/restore", requireTemplateEditor, validateTemplateParams, async (c) => {
      const result = await setJobTemplateArchived({
        organizationId: c.var.auth.organization.localOrganizationId,
        templateId: c.req.valid("param").templateId,
        userId: c.var.auth.user.localUserId,
        archived: false,
      });
      if (isErr(result)) return jobTemplateErrorResponse(c, result.error);
      return c.json({ jobTemplate: result.value }, 200);
    })
    .post(
      "/:templateId/apply",
      validateTemplateParams,
      validator("query", (value): { dryRun?: "true" } =>
        value.dryRun === "true" ? { dryRun: "true" } : {},
      ),
      jsonValidator(jobTemplateApplyBodySchema),
      async (c) => {
        if (!isJobCreateAllowed(c.var.auth.membership.role)) {
          return forbiddenResponse(c);
        }
        const body = c.req.valid("json");
        const project = await getOwnedProjectRecord(c.var.auth, body.projectId);
        if (!project) {
          return jobTemplateErrorResponse(c, {
            code: "project_not_found",
            message: "Project not found.",
          });
        }
        const idempotencyHeader = c.req.header("idempotency-key");
        let idempotencyKey: string | undefined;
        if (idempotencyHeader !== undefined) {
          const parsedKey = jobTemplateIdempotencyKeySchema.safeParse(idempotencyHeader);
          if (!parsedKey.success) {
            return badRequestResponse(c, "invalid_idempotency_key");
          }
          idempotencyKey = parsedKey.data;
        }
        const result = await applyJobTemplate({
          organizationId: c.var.auth.organization.localOrganizationId,
          templateId: c.req.valid("param").templateId,
          body: { ...body, projectId: project.id },
          userId: c.var.auth.user.localUserId,
          idempotencyKey,
          jobQueue: options.jobQueue,
          trigger: { kind: "user", userId: c.var.auth.user.localUserId },
          dryRun: c.req.valid("query").dryRun === "true",
        });
        if (isErr(result)) return jobTemplateErrorResponse(c, result.error);
        if (result.value.replayed) c.header("Idempotent-Replayed", "true");
        const { replayed, ...application } = result.value;
        return c.json(
          { application },
          replayed || c.req.valid("query").dryRun === "true" ? 200 : 201,
        );
      },
    );
}
