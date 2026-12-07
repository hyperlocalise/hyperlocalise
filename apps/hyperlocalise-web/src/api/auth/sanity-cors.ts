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

export const SANITY_INTEGRATION_ALLOWED_HEADERS = "Content-Type, X-Hyperlocalise-Api-Key";

/**
 * CORS for `/api/integrations/sanity/*`. These routes authenticate only with the API key
 * header, never cookies, and do not allow credentials, so any Studio origin may call them.
 * Self-hosted Studios on custom domains need no allowlist.
 */
export const sanityIntegrationCorsMiddleware = createMiddleware(async (c, next) => {
  c.header("Access-Control-Allow-Origin", "*");
  c.header("Access-Control-Allow-Headers", SANITY_INTEGRATION_ALLOWED_HEADERS);
  c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");

  if (c.req.method === "OPTIONS") {
    return c.body(null, 204);
  }

  await next();
});
