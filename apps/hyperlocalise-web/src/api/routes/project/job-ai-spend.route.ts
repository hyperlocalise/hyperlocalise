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
import { Hono } from "hono";
import { validator } from "hono/validator";

import { hasCapability } from "@/api/auth/policy";
import type { AuthVariables } from "@/api/auth/workos";
import { readJobAiSpend } from "@/lib/billing/job-ai-spend";

import { jobParamsSchema } from "./job.schema";
import { getOwnedProjectRecord, projectNotFoundResponse } from "./project.shared";

const validateParams = validator("param", (value, c) => {
  const parsed = jobParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : projectNotFoundResponse(c);
});

/** What a job used of the AI credit. Null for people who can't see billing. */
export function createJobAiSpendRoutes() {
  return new Hono<{ Variables: AuthVariables }>().get("/:jobId", validateParams, async (c) => {
    const { projectId, jobId } = c.req.valid("param");
    const project = await getOwnedProjectRecord(c.var.auth, projectId);
    if (!project) return projectNotFoundResponse(c);
    const spend = hasCapability(c.var.auth.membership.role, "billing:read")
      ? await readJobAiSpend({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: project.id,
          jobId,
        })
      : null;
    return c.json({ spend }, 200);
  });
}
