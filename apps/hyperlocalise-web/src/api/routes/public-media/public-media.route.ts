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

import { forwardPublicRequestToGoSvc } from "@/api/go-svc-public-forward";

/**
 * Public media (an image or MP4 a workflow made public) is served by go-svc at `/media/{fileId}`
 * (HL-920), with no credential. Links already handed out point here, so this route hands the
 * request over; go-svc answers with the same caching headers and ETag.
 */
export function createPublicMediaRoutes() {
  return new Hono().get("/:fileId", (c) =>
    forwardPublicRequestToGoSvc(c, `/media/${encodeURIComponent(c.req.param("fileId"))}`),
  );
}
