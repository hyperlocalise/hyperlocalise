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

import { requireApiKeyPermission, type ApiKeyAuthVariables } from "@/api/auth/api-key";
import { publicApiAuthMiddleware } from "@/api/auth/workos-agent";
import { forwardPublicRequestToGoSvc } from "@/api/go-svc-public-forward";

/**
 * `POST /v1/projects/{projectId}/files/translation-source`, the Files page's **Use translation
 * as source** for scripts, is served by go-svc (HL-920). This route stays for existing clients
 * and only hands the request over.
 */
export function createPublicTranslationSourceRoutes() {
  // Its own auth, not `use("*")`, which would also run on every other `/projects` route.
  return new Hono<{ Variables: ApiKeyAuthVariables }>().post(
    "/:projectId/files/translation-source",
    publicApiAuthMiddleware,
    requireApiKeyPermission("files:write"),
    (c) =>
      forwardPublicRequestToGoSvc(
        c,
        `/v1/projects/${encodeURIComponent(c.req.param("projectId"))}/files/translation-source`,
      ),
  );
}
