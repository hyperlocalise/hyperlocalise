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
import { createMiddleware } from "hono/factory";
import { validator } from "hono/validator";

import { isWorkspaceOperatorRole } from "@/api/auth/roles";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import {
  badRequestResponse,
  conflictResponse,
  forbiddenResponse,
  notFoundResponse,
} from "@/api/response.schema";
import { isErr } from "@/lib/primitives/result/results";
import {
  createLanguageGroup,
  deleteLanguageGroup,
  listLanguageGroups,
  updateLanguageGroup,
  type LanguageGroupError,
} from "@/lib/visual-workflows/language-groups";

import {
  createLanguageGroupBodySchema,
  languageGroupIdParamSchema,
  updateLanguageGroupBodySchema,
} from "./language-group.schema";

function groupErrorResponse(
  c: Parameters<typeof badRequestResponse>[0],
  error: LanguageGroupError,
) {
  if (error.code === "language_group_not_found") return notFoundResponse(c, error.code);
  if (error.code === "language_group_name_taken") {
    return conflictResponse(c, error.code, error.message);
  }
  return badRequestResponse(c, error.code, error.message);
}

const requireWorkspaceOperator = createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
  if (!isWorkspaceOperatorRole(c.var.auth.membership.role)) {
    return forbiddenResponse(c);
  }
  await next();
});

const validateGroupParams = validator("param", (value, c) => {
  const parsed = languageGroupIdParamSchema.safeParse(value);
  return parsed.success ? parsed.data : badRequestResponse(c, "invalid_language_group_id");
});

/**
 * Named sets of languages kept for the workspace ("Tier 1", "CJK"), offered wherever a workflow
 * step chooses languages. Every member reads them; workspace operators change them.
 */
export function createLanguageGroupRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      const languageGroups = await listLanguageGroups(c.var.auth.organization.localOrganizationId);
      return c.json({ languageGroups }, 200);
    })
    .post(
      "/",
      requireWorkspaceOperator,
      validator("json", (value, c) => {
        const parsed = createLanguageGroupBodySchema.safeParse(value);
        return parsed.success
          ? parsed.data
          : badRequestResponse(
              c,
              "invalid_language_group_payload",
              "Language group payload is invalid.",
              parsed.error.flatten(),
            );
      }),
      async (c) => {
        const result = await createLanguageGroup(
          c.var.auth.organization.localOrganizationId,
          c.req.valid("json"),
        );
        return isErr(result)
          ? groupErrorResponse(c, result.error)
          : c.json({ languageGroup: result.value }, 201);
      },
    )
    .patch(
      "/:groupId",
      requireWorkspaceOperator,
      validateGroupParams,
      validator("json", (value, c) => {
        const parsed = updateLanguageGroupBodySchema.safeParse(value);
        return parsed.success
          ? parsed.data
          : badRequestResponse(
              c,
              "invalid_language_group_payload",
              "Language group payload is invalid.",
              parsed.error.flatten(),
            );
      }),
      async (c) => {
        const result = await updateLanguageGroup(
          c.var.auth.organization.localOrganizationId,
          c.req.valid("param").groupId,
          c.req.valid("json"),
        );
        return isErr(result)
          ? groupErrorResponse(c, result.error)
          : c.json({ languageGroup: result.value }, 200);
      },
    )
    .delete("/:groupId", requireWorkspaceOperator, validateGroupParams, async (c) => {
      const result = await deleteLanguageGroup(
        c.var.auth.organization.localOrganizationId,
        c.req.valid("param").groupId,
      );
      if (isErr(result)) return groupErrorResponse(c, result.error);
      return c.body(null, 204);
    });
}
