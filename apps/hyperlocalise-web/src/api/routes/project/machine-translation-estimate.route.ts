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
import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import { isErr } from "@/lib/primitives/result/results";
import { estimateMachineTranslation } from "@/lib/translation/machine-translation-estimate";

import { jobProjectParamsSchema } from "./job.schema";
import { machineTranslationEstimateBodySchema } from "./machine-translation-estimate.schema";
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
  const parsed = machineTranslationEstimateBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_machine_translation_estimate",
      "Invalid estimate payload",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

/** What jobs would send to a machine translation engine, before they are created. */
export function createMachineTranslationEstimateRoutes() {
  return new Hono<{ Variables: AuthVariables }>().post(
    "/",
    validateParams,
    validateBody,
    async (c) => {
      if (!isJobCreateAllowed(c.var.auth.membership.role)) return projectForbiddenResponse(c);
      const project = await getOwnedProjectRecord(c.var.auth, c.req.valid("param").projectId);
      if (!project) return projectNotFoundResponse(c);

      const { engine, jobs } = c.req.valid("json");
      for (const job of jobs) {
        const locales = validateJobLocalesAgainstProject(
          project,
          job.type === "file" ? job.fileInput : job.keysInput,
        );
        if (isErr(locales)) {
          return badRequestResponse(c, locales.error.code, locales.error.message);
        }
      }

      const estimate = await estimateMachineTranslation({
        organizationId: c.var.auth.organization.localOrganizationId,
        projectId: project.id,
        engineId: engine,
        jobs,
      });
      return c.json({ estimate }, 200);
    },
  );
}
