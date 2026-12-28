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
import { z } from "zod";

import { badRequestResponse } from "@/api/response.schema";
import {
  createAutomationAssistantSessionRoutes,
  type AutomationAssistantPersonVariables,
} from "@/api/routes/workspace-automation/automation-assistant.route";

/** Who go-svc asks for. It has checked that they may manage the workspace's automations. */
export const IRIS_ORGANIZATION_HEADER = "X-Hyperlocalise-Organization-Id";
export const IRIS_USER_HEADER = "X-Hyperlocalise-User-Id";

const personSchema = z.object({ organizationId: z.uuid(), userId: z.uuid() });

/**
 * The automation assistant for Iris, asked for by go-svc, which passes the reply on as it is
 * written. Mount this behind the check of go-svc's service token: it trusts the headers.
 */
export function createIrisAutomationAssistantRoutes() {
  return new Hono<{ Variables: AutomationAssistantPersonVariables }>()
    .use("*", async (c, next) => {
      const person = personSchema.safeParse({
        organizationId: c.req.header(IRIS_ORGANIZATION_HEADER),
        userId: c.req.header(IRIS_USER_HEADER),
      });
      if (!person.success) {
        return badRequestResponse(c, "invalid_person", "organization and user are required");
      }
      c.set("assistantPerson", person.data);
      return next();
    })
    .route("/", createAutomationAssistantSessionRoutes());
}
