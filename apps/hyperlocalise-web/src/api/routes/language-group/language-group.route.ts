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
import { and, count, eq } from "drizzle-orm";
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
import { db, schema } from "@/lib/database/client";

import {
  createLanguageGroupBodySchema,
  languageGroupIdParamSchema,
  MAX_LANGUAGE_GROUPS,
  updateLanguageGroupBodySchema,
} from "./language-group.schema";

const groups = schema.workspaceLanguageGroups;
const groupFields = { id: groups.id, name: groups.name, locales: groups.locales };

/** Postgres reports a second group of the same name in a workspace as a unique violation. */
function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    if ((current as { code?: unknown }).code === "23505") return true;
  }
  return false;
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
      const languageGroups = await db
        .select(groupFields)
        .from(groups)
        .where(eq(groups.organizationId, c.var.auth.organization.localOrganizationId))
        .orderBy(groups.name);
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
        const body = c.req.valid("json");
        const organizationId = c.var.auth.organization.localOrganizationId;
        const [existing] = await db
          .select({ value: count() })
          .from(groups)
          .where(eq(groups.organizationId, organizationId));
        if ((existing?.value ?? 0) >= MAX_LANGUAGE_GROUPS) {
          return badRequestResponse(
            c,
            "language_group_limit_reached",
            `A workspace keeps at most ${MAX_LANGUAGE_GROUPS} language groups.`,
          );
        }
        try {
          const [languageGroup] = await db
            .insert(groups)
            .values({ organizationId, name: body.name, locales: body.locales })
            .returning(groupFields);
          return c.json({ languageGroup: languageGroup! }, 201);
        } catch (error) {
          if (isUniqueViolation(error)) {
            return conflictResponse(
              c,
              "language_group_name_taken",
              "A language group with this name already exists.",
            );
          }
          throw error;
        }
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
        const body = c.req.valid("json");
        try {
          const [languageGroup] = await db
            .update(groups)
            .set({
              ...(body.name !== undefined ? { name: body.name } : {}),
              ...(body.locales !== undefined ? { locales: body.locales } : {}),
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(groups.id, c.req.valid("param").groupId),
                eq(groups.organizationId, c.var.auth.organization.localOrganizationId),
              ),
            )
            .returning(groupFields);
          if (!languageGroup) return notFoundResponse(c, "language_group_not_found");
          return c.json({ languageGroup }, 200);
        } catch (error) {
          if (isUniqueViolation(error)) {
            return conflictResponse(
              c,
              "language_group_name_taken",
              "A language group with this name already exists.",
            );
          }
          throw error;
        }
      },
    )
    .delete("/:groupId", requireWorkspaceOperator, validateGroupParams, async (c) => {
      const [deleted] = await db
        .delete(groups)
        .where(
          and(
            eq(groups.id, c.req.valid("param").groupId),
            eq(groups.organizationId, c.var.auth.organization.localOrganizationId),
          ),
        )
        .returning({ id: groups.id });
      if (!deleted) return notFoundResponse(c, "language_group_not_found");
      return c.body(null, 204);
    });
}
