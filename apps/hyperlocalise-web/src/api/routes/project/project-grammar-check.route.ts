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

import { isAiActionAllowed } from "@/api/auth/capability-guards";
import type { AuthVariables } from "@/api/auth/workos";
import { aiFeaturesErrorResponse } from "@/api/billing/ai-features-response";
import { badRequestResponse, serviceUnavailableResponse } from "@/api/response.schema";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import {
  resolveTaskRouteProjectAccess,
  taskRouteAccessCovers,
  taskRouteAccessIsTaskScoped,
} from "@/lib/projects/jobs/task-access";
import { checkLiveGrammar } from "@/lib/qa/live-grammar-check";
import { qaCheckLevelForLocale, resolveQaPolicy } from "@/packages/qa/setting-checks/qa-policy";

import { projectGrammarCheckBodySchema } from "./project-grammar-check.schema";
import { projectIdParamsSchema } from "./project.schema";
import {
  invalidProjectPayloadResponse,
  projectForbiddenResponse,
  projectNotFoundResponse,
} from "./project.shared";

const validateParams = validator("param", (value, c) => {
  const parsed = projectIdParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : projectNotFoundResponse(c);
});

const validateBody = validator("json", (value, c) => {
  const parsed = projectGrammarCheckBodySchema.safeParse(value);
  return parsed.success ? parsed.data : invalidProjectPayloadResponse(c);
});

/** The `grammar` check of the text someone has open in the editor. */
export function createProjectGrammarCheckRoutes(
  options: { deferAfterResponse?: (task: () => Promise<unknown>) => void } = {},
) {
  return new Hono<{ Variables: AuthVariables }>().post(
    "/",
    validateParams,
    validateBody,
    async (c) => {
      if (!isAiActionAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const { projectId } = c.req.valid("param");
      const body = c.req.valid("json");
      const organizationId = c.var.auth.organization.localOrganizationId;
      // Someone here only through a task does not see the project's AI checks.
      const access = await resolveTaskRouteProjectAccess(c.var.auth, projectId);
      if (
        !access ||
        !taskRouteAccessCovers(access, { locale: body.targetLocale }) ||
        taskRouteAccessIsTaskScoped(access, body.targetLocale)
      ) {
        return projectNotFoundResponse(c);
      }
      const [project] = await db
        .select({
          sourceLocale: schema.projects.sourceLocale,
          qaCheckPolicy: schema.projects.qaCheckPolicy,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.id, projectId),
            eq(schema.projects.organizationId, organizationId),
            eq(schema.projects.source, "native"),
          ),
        )
        .limit(1);
      if (!project) {
        return projectNotFoundResponse(c);
      }
      // It spends the workspace's AI credit, so the project's setting decides, not the browser.
      const { grammar } = resolveQaPolicy(project.qaCheckPolicy);
      if (!qaCheckLevelForLocale(grammar, body.targetLocale).enabled) {
        return badRequestResponse(
          c,
          "grammar_check_off",
          "The grammar check is off for this language.",
        );
      }

      const result = await checkLiveGrammar(
        {
          organizationId,
          projectId,
          translationKeyId: body.translationKeyId ?? null,
          sourceLocale: project.sourceLocale ?? "",
          targetLocale: body.targetLocale,
          sourceText: body.sourceText,
          targetText: body.targetText,
          signal: c.req.raw.signal,
        },
        { defer: options.deferAfterResponse },
      );
      if (isErr(result)) {
        return result.error.code === "grammar_check_failed"
          ? serviceUnavailableResponse(
              c,
              result.error.code,
              "Could not check the grammar. Try again.",
            )
          : aiFeaturesErrorResponse(c, result.error);
      }
      return c.json({ mistakes: result.value }, 200);
    },
  );
}
