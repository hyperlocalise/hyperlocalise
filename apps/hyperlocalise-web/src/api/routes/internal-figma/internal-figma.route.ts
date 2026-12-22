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
import { createMiddleware } from "hono/factory";
import { validator } from "hono/validator";

import {
  badRequestResponse,
  notFoundResponse,
  serviceUnavailableResponse,
  unauthorizedResponse,
} from "@/api/response.schema";
import { checkFigmaAccessTokenBodySchema } from "@/api/routes/internal-figma/internal-figma.schema";
import { getFigmaConnectionByOauthAccessToken } from "@/lib/figma/oauth";
import { verifyGoSvcServiceToken } from "@/lib/go-svc/go-svc-service-token";
import { createLogger } from "@/lib/log";

const logger = createLogger("internal-figma");

const goSvcServiceTokenMiddleware = createMiddleware(async (c, next) => {
  const auth = verifyGoSvcServiceToken(c.req.raw);
  if (!auth.ok) {
    if (auth.reason === "misconfigured") {
      logger.warn(
        { reason: "misconfigured" },
        "Figma token check rejected; service token is not configured",
      );
      return serviceUnavailableResponse(c, "figma_access_token_check_misconfigured");
    }
    return unauthorizedResponse(c, "unauthorized", "missing server call token");
  }

  await next();
});

/**
 * go-svc asks here whether a Figma plugin access token is valid. The stored digests are keyed
 * by PROVIDER_CREDENTIALS_MASTER_KEY, which go-svc does not have.
 */
export function createInternalFigmaRoutes() {
  return new Hono().use("*", goSvcServiceTokenMiddleware).post(
    "/access-token",
    validator("json", (value, c) => {
      const parsed = checkFigmaAccessTokenBodySchema.safeParse(value);
      if (!parsed.success) {
        return badRequestResponse(c, "invalid_figma_access_token_payload");
      }
      return parsed.data;
    }),
    async (c) => {
      const connection = await getFigmaConnectionByOauthAccessToken(
        c.req.valid("json").accessToken,
      );
      if (!connection) {
        return notFoundResponse(
          c,
          "figma_access_token_invalid",
          "Hyperlocalise access token is invalid or expired.",
        );
      }
      return c.json(
        { figmaAccessToken: { connectionId: connection.id, userId: connection.userId } },
        200,
      );
    },
  );
}
