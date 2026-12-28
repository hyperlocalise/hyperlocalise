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

import { hasCapability } from "@/api/auth/policy";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { forbiddenResponse } from "@/api/response.schema";
import { listAccountSyncs } from "@/lib/projects/content-sync/account-syncs";

export function createAccountSyncsRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      const { membership, organization, user } = c.var.auth;
      if (!hasCapability(membership.role, "integrations:read")) {
        return forbiddenResponse(c);
      }
      const accountSyncs = await listAccountSyncs({
        organizationId: organization.localOrganizationId,
        workosUserId: user.workosUserId,
      });
      return c.json({ accountSyncs }, 200);
    });
}
