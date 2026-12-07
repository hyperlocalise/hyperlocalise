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

import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { apiErrorResponse } from "@/api/response.schema";
import { resolveMemoryCapabilities } from "@/lib/memory/memory-capabilities";
import { toMemoryRecord, toVirtualMemoryRecord } from "@/lib/memory/memory-records";

import { memoryIdParamsSchema } from "./memory.schema";
import { memoryNotFoundResponse } from "./memory.shared";

const validateMemoryParams = validator("param", (value, c) => {
  const parsed = memoryIdParamsSchema.safeParse(value);

  if (!parsed.success) {
    return memoryNotFoundResponse(c);
  }

  return parsed.data;
});

/**
 * Serves live provider translation memories, which go-svc cannot resolve yet.
 * Every other translation-memory route is served by go-svc.
 */
export function createMemoryRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/:memoryId", validateMemoryParams, async (c) => {
      const params = c.req.valid("param");
      const resolved = await resolveMemoryCapabilities(c.var.auth, params.memoryId);

      if (resolved.kind === "not_found") {
        return memoryNotFoundResponse(c);
      }
      if (resolved.kind === "unavailable") {
        return apiErrorResponse(c, 503, "memory_unavailable", "Translation memory unavailable");
      }

      const { resource, capabilities } = resolved.value;
      return c.json(
        {
          memory: resource.persistedMemory
            ? toMemoryRecord(resource.persistedMemory, capabilities)
            : toVirtualMemoryRecord(resource, capabilities),
        },
        200,
      );
    });
}
