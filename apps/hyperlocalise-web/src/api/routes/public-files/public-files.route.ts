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
 * `POST /api/v1/files` and `GET /api/v1/files/:fileId/download` are served by go-svc (HL-920),
 * with native and TMS-linked uploads. These routes stay for released CLIs and plugins and only
 * hand the request over, credential and body unchanged.
 */
export function createPublicFileRoutes() {
  return new Hono<{ Variables: ApiKeyAuthVariables }>()
    .use("*", publicApiAuthMiddleware)
    .post("/", requireApiKeyPermission("files:write"), (c) =>
      forwardPublicRequestToGoSvc(c, "/v1/files"),
    )
    .get("/:fileId/download", requireApiKeyPermission("files:read"), (c) =>
      forwardPublicRequestToGoSvc(
        c,
        `/v1/files/${encodeURIComponent(c.req.param("fileId"))}/download`,
      ),
    );
}
