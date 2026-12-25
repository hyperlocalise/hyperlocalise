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

import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { aiCostForRole } from "@/api/billing/ai-cost-for-role";
import { validationErrorResponse } from "@/api/errors";
import { readAiCreditLeft } from "@/lib/billing/ai-credit-left";
import { AI_ACTIONS, readPastActionCost } from "@/lib/billing/past-action-cost";

const paramsSchema = z.object({ action: z.enum(AI_ACTIONS) });

const validateParams = validator("param", (value, c) => {
  const parsed = paramsSchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : validationErrorResponse(c, "invalid_ai_action", "Unknown AI action", parsed.error.issues);
});

/** What one image, video or document would cost, and the AI credit left to make it. */
export function createAiActionCostRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/:action", validateParams, async (c) => {
      const organizationId = c.var.auth.organization.localOrganizationId;
      const [costUsd, credit] = await Promise.all([
        readPastActionCost({ organizationId, action: c.req.valid("param").action }),
        readAiCreditLeft(organizationId),
      ]);
      return c.json(
        { estimate: aiCostForRole({ costUsd, credit }, c.var.auth.membership.role) },
        200,
      );
    });
}
