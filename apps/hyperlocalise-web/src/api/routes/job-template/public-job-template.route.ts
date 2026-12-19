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
import { validator } from "hono/validator";

import {
  requireApiKeyPermission,
  storedOrganizationApiKeyId,
  type ApiKeyAuthVariables,
} from "@/api/auth/api-key";
import { getAccessibleProjectIds, hasOrganizationWideProjectAccess } from "@/api/auth/team-access";
import { publicApiAuthMiddleware } from "@/api/auth/workos-agent";
import { apiErrorResponse, badRequestResponse } from "@/api/response.schema";
import { invalidPublicBodyResponse } from "@/api/unknown-fields";
import { isErr } from "@/lib/primitives/result/results";
import { applyJobTemplate } from "@/lib/projects/job-templates/apply-job-template";
import { jobTemplateErrorStatus } from "@/lib/projects/job-templates/job-template-types";
import {
  getJobTemplate,
  listJobTemplates,
} from "@/lib/projects/job-templates/job-templates-service";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";

import {
  jobTemplateIdempotencyKeySchema,
  jobTemplateIdParamSchema,
  publicJobTemplateApplyBodySchema,
} from "./job-template.schema";

type JobTemplateError = { code: string; message: string; details?: Record<string, unknown> };

function jobTemplateErrorResponse(c: Context, error: JobTemplateError) {
  return apiErrorResponse(
    c,
    jobTemplateErrorStatus(error.code),
    error.code,
    error.message,
    error.details,
  );
}

/**
 * `/api/v1/job-templates`: list and read the workspace's job templates, and apply one to make
 * its chain of tasks. The same apply as the app, with an API key's project access.
 */
export function createPublicJobTemplateRoutes(options: {
  jobQueue: JobQueue<TranslationJobEventData>;
}) {
  return new Hono<{ Variables: ApiKeyAuthVariables }>()
    .use("*", publicApiAuthMiddleware)
    .get("/", requireApiKeyPermission("jobs:read"), async (c) => {
      const jobTemplates = await listJobTemplates({
        organizationId: c.var.auth.organization.localOrganizationId,
      });
      return c.json({ jobTemplates }, 200);
    })
    .get(
      "/:templateId",
      requireApiKeyPermission("jobs:read"),
      validator("param", (value, c) => {
        const parsed = jobTemplateIdParamSchema.safeParse(value);
        return parsed.success ? parsed.data : badRequestResponse(c, "invalid_job_template_id");
      }),
      async (c) => {
        const result = await getJobTemplate({
          organizationId: c.var.auth.organization.localOrganizationId,
          templateId: c.req.valid("param").templateId,
        });
        if (isErr(result)) return jobTemplateErrorResponse(c, result.error);
        return c.json({ jobTemplate: result.value }, 200);
      },
    )
    .post(
      "/:templateId/apply",
      requireApiKeyPermission("jobs:write"),
      validator("param", (value, c) => {
        const parsed = jobTemplateIdParamSchema.safeParse(value);
        return parsed.success ? parsed.data : badRequestResponse(c, "invalid_job_template_id");
      }),
      validator("query", (value): { dryRun?: "true" } =>
        value.dryRun === "true" ? { dryRun: "true" } : {},
      ),
      validator("json", (value, c) => {
        const parsed = publicJobTemplateApplyBodySchema.safeParse(value);
        return parsed.success
          ? parsed.data
          : invalidPublicBodyResponse(
              c,
              "invalid_job_template_payload",
              parsed.error,
              "Job template apply payload is invalid.",
              parsed.error.flatten(),
            );
      }),
      async (c) => {
        const body = c.req.valid("json");
        const teamAccess = c.var.auth.teamAccess;
        if (!hasOrganizationWideProjectAccess(teamAccess)) {
          const accessible = await getAccessibleProjectIds(teamAccess);
          if (!accessible.includes(body.projectId)) {
            return jobTemplateErrorResponse(c, {
              code: "project_not_found",
              message: "Project not found.",
            });
          }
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
        const apiKeyId = storedOrganizationApiKeyId(c.var.auth);
        const result = await applyJobTemplate({
          organizationId: c.var.auth.organization.localOrganizationId,
          templateId: c.req.valid("param").templateId,
          body,
          userId: teamAccess.user.localUserId,
          apiKeyId: apiKeyId ?? null,
          idempotencyKey,
          jobQueue: options.jobQueue,
          trigger: apiKeyId ? { kind: "api_key", apiKeyId } : undefined,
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
