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
import { z } from "zod";

import { externalTmsMiddleware } from "@/api/auth/external-tms";
import { hasCapability } from "@/api/auth/policy";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { isErr } from "@/lib/primitives/result/results";
import { getTmsProviderConnection } from "@/lib/providers/jobs/tms-provider-live";
import { getTmsProviderLiveJobFileDetail } from "@/lib/providers/jobs/tms-provider-live-job-files";
import { tmsProviderLiveErrorResponse } from "@/lib/providers/jobs/tms-provider-live-error-response";

const jobFileDetailQuerySchema = z.object({
  sourcePath: z.string().min(1),
});

const validateJobFileDetailQuery = validator("query", (value, c) => {
  const parsed = jobFileDetailQuerySchema.safeParse(value);
  if (!parsed.success) {
    return c.json({ error: "invalid_query" }, 400);
  }

  return parsed.data;
});

export function createTmsProviderRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware, externalTmsMiddleware)
    .get("/connection", async (c) => {
      // Only which TMS is connected and whether it works, no secrets: anyone who may read its
      // projects needs it, or their glossaries, projects and jobs pages offer to connect one.
      if (!hasCapability(c.var.auth.membership.role, "projects:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      try {
        const connection = await getTmsProviderConnection(
          c.var.auth.organization.localOrganizationId,
        );
        if (!connection) {
          return c.json({ error: "no_active_tms_provider" }, 404);
        }

        return c.json({ connection }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/jobs/:encodedJobId/files/detail", validateJobFileDetailQuery, async (c) => {
      if (!hasCapability(c.var.auth.membership.role, "jobs:read")) {
        return c.json({ error: "forbidden" }, 403);
      }

      const query = c.req.valid("query");

      const file = await getTmsProviderLiveJobFileDetail(
        c.var.auth.organization.localOrganizationId,
        c.req.param("encodedJobId"),
        query.sourcePath,
        { actorUserId: c.var.auth.user.localUserId },
      );
      if (isErr(file)) {
        return tmsProviderLiveErrorResponse(c, file.error);
      }
      if (!file.value) {
        return c.json({ error: "file_not_found" }, 404);
      }

      return c.json({ file: file.value }, 200);
    });
}
