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
 * A source file's translated file or image in one language is served by go-svc (HL-920). These
 * routes stay for released CLIs and only hand the request over, query included.
 */
export function createPublicImageRoutes() {
  return new Hono<{ Variables: ApiKeyAuthVariables }>()
    .use("*", publicApiAuthMiddleware)
    .get("/:projectId/files/download", requireApiKeyPermission("files:read"), (c) =>
      forwardPublicRequestToGoSvc(
        c,
        `/v1/projects/${encodeURIComponent(c.req.param("projectId"))}/files/download`,
      ),
    )
    .get("/:projectId/images/download", requireApiKeyPermission("files:read"), (c) =>
      forwardPublicRequestToGoSvc(
        c,
        `/v1/projects/${encodeURIComponent(c.req.param("projectId"))}/images/download`,
      ),
    );
}
