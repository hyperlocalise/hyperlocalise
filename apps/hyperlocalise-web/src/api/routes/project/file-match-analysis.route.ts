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

import type { AuthVariables } from "@/api/auth/workos";
import { validationErrorResponse } from "@/api/errors";
import {
  badRequestResponse,
  notFoundResponse,
  serviceUnavailableResponse,
} from "@/api/response.schema";
import { db, schema } from "@/lib/database/client";
import {
  resolveTaskRouteProjectAccess,
  taskRouteAccessIsTaskScoped,
} from "@/lib/projects/jobs/task-access";
import { analyseFileMatches } from "@/lib/reporting/file-match-analysis";
import { MemoryMatchUnavailableError } from "@/lib/reporting/memory-matches";

import { jobProjectParamsSchema } from "./job.schema";
import { projectNotFoundResponse } from "./project.shared";

/** Within the API's own limit (`maxDuration`, 300 seconds), so a slow match gets an answer. */
const ANALYSIS_BUDGET_MS = 240_000;

const querySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2_048),
  targetLocale: z.string().trim().min(1).max(32),
});

const validateParams = validator("param", (value, c) => {
  const parsed = jobProjectParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : projectNotFoundResponse(c);
});

const validateQuery = validator("query", (value, c) => {
  const parsed = querySchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : validationErrorResponse(
        c,
        "invalid_file_match_analysis",
        "Invalid analysis query",
        parsed.error.issues,
      );
});

/**
 * How much of a file the project's memories already translate into one language. One language a
 * request, so a large file answers language by language.
 */
export function createFileMatchAnalysisRoutes() {
  return new Hono<{ Variables: AuthVariables }>().get(
    "/",
    validateParams,
    validateQuery,
    async (c) => {
      const { projectId } = c.req.valid("param");
      const { sourcePath, targetLocale } = c.req.valid("query");
      const access = await resolveTaskRouteProjectAccess(c.var.auth, projectId);
      // Not for people who are here through a task: a task shows its own analysis.
      if (!access || taskRouteAccessIsTaskScoped(access, targetLocale)) {
        return projectNotFoundResponse(c);
      }
      const organizationId = c.var.auth.organization.localOrganizationId;
      const [project] = await db
        .select({
          source: schema.projects.source,
          sourceLocale: schema.projects.sourceLocale,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.id, projectId),
            eq(schema.projects.organizationId, organizationId),
          ),
        );
      if (!project) return projectNotFoundResponse(c);
      if (project.source !== "native" || !project.sourceLocale) {
        return badRequestResponse(
          c,
          "analysis_not_supported",
          "Only native projects with a source language can be analysed",
        );
      }
      if (!project.targetLocales?.includes(targetLocale)) {
        return badRequestResponse(
          c,
          "invalid_target_locale",
          "The project does not translate into this language",
        );
      }

      try {
        const analysis = await analyseFileMatches({
          organizationId,
          projectId,
          sourcePath,
          sourceLocale: project.sourceLocale,
          targetLocale,
          signal: AbortSignal.timeout(ANALYSIS_BUDGET_MS),
        });
        return analysis
          ? c.json({ analysis }, 200)
          : notFoundResponse(c, "file_not_found", "File not found");
      } catch (error) {
        if (error instanceof MemoryMatchUnavailableError) {
          return serviceUnavailableResponse(
            c,
            "memory_match_unavailable",
            "The translation memory could not be compared with this file. Try again later.",
          );
        }
        throw error;
      }
    },
  );
}
