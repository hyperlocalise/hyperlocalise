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

import { isJobCreateAllowed } from "@/api/auth/capability-guards";
import type { AuthVariables } from "@/api/auth/workos";
import { validationErrorResponse } from "@/api/errors";
import { badRequestResponse } from "@/api/response.schema";
import { isErr } from "@/lib/primitives/result/results";

import { jobProjectParamsSchema } from "./job.schema";
import { jobCostEstimateBodySchema } from "./job-cost-estimate.schema";
import { projectJobCostEstimate } from "./job-cost-estimate.shared";
import {
  getOwnedProjectRecord,
  projectForbiddenResponse,
  projectNotFoundResponse,
} from "./project.shared";

const validateParams = validator("param", (value, c) => {
  const parsed = jobProjectParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : projectNotFoundResponse(c);
});

const validateBody = validator("json", (value, c) => {
  const parsed = jobCostEstimateBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_job_cost_estimate",
      "Invalid estimate payload",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

/**
 * What jobs would cost before they are created, and the AI credit left. People who can't see
 * billing get no amounts, only whether the credit is enough.
 */
export function createJobCostEstimateRoutes() {
  return new Hono<{ Variables: AuthVariables }>().post(
    "/",
    validateParams,
    validateBody,
    async (c) => {
      if (!isJobCreateAllowed(c.var.auth.membership.role)) return projectForbiddenResponse(c);
      const project = await getOwnedProjectRecord(c.var.auth, c.req.valid("param").projectId);
      if (!project) return projectNotFoundResponse(c);

      const estimate = await projectJobCostEstimate({
        project,
        role: c.var.auth.membership.role,
        parts: c.req.valid("json").parts,
      });
      if (isErr(estimate)) {
        return badRequestResponse(c, estimate.error.code, estimate.error.message);
      }
      return c.json({ estimate: estimate.value }, 200);
    },
  );
}
