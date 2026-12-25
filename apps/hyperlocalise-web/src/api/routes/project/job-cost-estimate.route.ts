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
import { hasCapability } from "@/api/auth/policy";
import type { AuthVariables } from "@/api/auth/workos";
import { validationErrorResponse } from "@/api/errors";
import { badRequestResponse } from "@/api/response.schema";
import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { isErr } from "@/lib/primitives/result/results";
import { estimateJobCost, type JobCostEstimate } from "@/lib/translation/job-cost-estimate";

import { jobProjectParamsSchema } from "./job.schema";
import { jobCostEstimateBodySchema } from "./job-cost-estimate.schema";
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

      const { parts } = c.req.valid("json");
      for (const job of parts.flatMap(({ jobs }) => jobs)) {
        const locales = validateJobLocalesAgainstProject(
          project,
          job.type === "file" ? job.fileInput : job.keysInput,
        );
        if (isErr(locales)) {
          return badRequestResponse(c, locales.error.code, locales.error.message);
        }
      }

      const estimate = await estimateJobCost({
        organizationId: c.var.auth.organization.localOrganizationId,
        projectId: project.id,
        parts,
      });
      return c.json({ estimate: estimateFor(estimate, c.var.auth.membership.role) }, 200);
    },
  );
}

/** The estimate as a role may see it. */
function estimateFor(
  { credit, costUsd, ...estimate }: JobCostEstimate,
  role: OrganizationMembershipRole,
) {
  const showsAmounts = hasCapability(role, "billing:read");
  const amounts = showsAmounts
    ? { costUsd, leftUsd: credit?.leftUsd ?? null, grantedUsd: credit?.grantedUsd ?? null }
    : null;
  return {
    ...estimate,
    languages: estimate.languages.map((language) =>
      showsAmounts ? language : { ...language, costUsd: null },
    ),
    amounts,
    credit: credit && {
      level: credit.level,
      /** Null when the cost is not known. */
      enough:
        credit.level === "unlimited"
          ? true
          : credit.level === "none"
            ? false
            : costUsd === null || credit.leftUsd === null
              ? null
              : costUsd <= credit.leftUsd,
      resetAt: credit.resetAt,
    },
    canChangePlan: hasCapability(role, "billing:write"),
  };
}
