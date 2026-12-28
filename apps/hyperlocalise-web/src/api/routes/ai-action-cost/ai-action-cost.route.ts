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
import { readAiActionPayer } from "@/lib/billing/ai-action-payer";
import { AI_ACTIONS, readPastActionCost } from "@/lib/billing/past-action-cost";

const paramsSchema = z.object({ action: z.enum(AI_ACTIONS) });

/** The language that the action writes, which can have a model of its own. */
const querySchema = z.object({ locale: z.string().trim().min(1).max(64).optional() });

const validateQuery = validator("query", (value, c) => {
  const parsed = querySchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : validationErrorResponse(c, "invalid_locale", "Invalid language", parsed.error.issues);
});

const validateParams = validator("param", (value, c) => {
  const parsed = paramsSchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : validationErrorResponse(c, "invalid_ai_action", "Unknown AI action", parsed.error.issues);
});

/** What one AI action would cost, who pays for it, and the AI credit left. */
export function createAiActionCostRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/:action", validateParams, validateQuery, async (c) => {
      const organizationId = c.var.auth.organization.localOrganizationId;
      const { action } = c.req.valid("param");
      const payer = await readAiActionPayer({
        organizationId,
        action,
        locale: c.req.valid("query").locale,
      });
      if (payer.kind === "own_key") {
        return c.json({ ownKey: { provider: payer.provider }, estimate: null }, 200);
      }
      const [costUsd, credit] = await Promise.all([
        payer.kind === "credit_without_past"
          ? null
          : readPastActionCost({ organizationId, action }),
        payer.kind === "credit_unchecked" ? null : readAiCreditLeft(organizationId),
      ]);
      return c.json(
        {
          ownKey: null,
          estimate: aiCostForRole({ costUsd, credit }, c.var.auth.membership.role),
        },
        200,
      );
    });
}
