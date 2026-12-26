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
import { createMiddleware } from "hono/factory";
import { externalTmsEnabled } from "@/lib/flags/external-tms-access";
import { forbiddenResponse } from "@/api/response.schema";
import type { AuthVariables } from "./workos";

export const externalTmsMiddleware = createMiddleware<{ Variables: AuthVariables }>(
  async (c, next) => {
    if (!(await externalTmsEnabled(c.var.auth.organization.workosOrganizationId))) {
      return forbiddenResponse(c);
    }
    await next();
  },
);
