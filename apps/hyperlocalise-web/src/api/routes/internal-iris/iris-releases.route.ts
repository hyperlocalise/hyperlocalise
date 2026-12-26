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
import { z } from "zod";

import { resolveApiKeyTeamAccessContext } from "@/api/auth/api-key-access";
import type { AuthVariables } from "@/api/auth/workos";
import { badRequestResponse, forbiddenResponse } from "@/api/response.schema";
import { createOtaDistributionRoutes } from "@/api/routes/ota-distribution/ota-distribution.route";

import { IRIS_ORGANIZATION_HEADER, IRIS_USER_HEADER } from "./iris-automation-assistant.route";

const personSchema = z.object({ organizationId: z.uuid(), userId: z.uuid() });

/** Signs in the person go-svc names, with the role and teams they have now. */
const personAuthMiddleware = createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
  const person = personSchema.safeParse({
    organizationId: c.req.header(IRIS_ORGANIZATION_HEADER),
    userId: c.req.header(IRIS_USER_HEADER),
  });
  if (!person.success) {
    return badRequestResponse(c, "invalid_person", "organization and user are required");
  }
  const auth = await resolveApiKeyTeamAccessContext({
    organizationId: person.data.organizationId,
    createdByUserId: person.data.userId,
  });
  if (!auth) {
    return forbiddenResponse(c);
  }
  c.set("auth", auth);
  return next();
});

/**
 * A project's Releases page for Iris, asked for by go-svc: the same routes as the web app's own.
 * Mount this behind the check of go-svc's service token: it trusts the headers.
 */
export function createIrisReleasesRoutes() {
  return new Hono().route(
    "/:projectId/ota-distributions",
    createOtaDistributionRoutes(personAuthMiddleware),
  );
}
