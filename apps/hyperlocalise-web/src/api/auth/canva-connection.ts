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

import { forbiddenResponse, unauthorizedResponse } from "@/api/response.schema";
import { assertApiKeyUsableForCanva, getCanvaConnectionByToken } from "@/lib/canva/connections";
import { getCanvaConnectionByOauthAccessToken } from "@/lib/canva/oauth";
import type { CanvaVerifiedUser } from "@/lib/canva/types";

export type CanvaConnectionVariables = {
  canvaConnection: {
    id: string;
    /** The person who signed in. Null for a connection token, which belongs to no one person. */
    userId: string | null;
    organizationId: string;
    apiKeyId: string;
    projectId: string | null;
    sourceLocale: string;
    targetLocales: string[];
    canvaBrandId: string | null;
    enabled: boolean;
  };
  canvaUser?: CanvaVerifiedUser;
};

const CONNECTION_TOKEN_HEADER = "x-hyperlocalise-connection-token";
const ACCESS_TOKEN_HEADER = "x-hyperlocalise-access-token";

export const canvaConnectionAuthMiddleware = createMiddleware<{
  Variables: CanvaConnectionVariables;
}>(async (c, next) => {
  const accessToken = c.req.header(ACCESS_TOKEN_HEADER)?.trim();
  const connectionToken = c.req.header(CONNECTION_TOKEN_HEADER)?.trim();
  if (!accessToken && !connectionToken) {
    return unauthorizedResponse(
      c,
      "canva_connection_token_required",
      "A Hyperlocalise access token or Canva connection token is required.",
    );
  }

  const connection = accessToken
    ? await getCanvaConnectionByOauthAccessToken(accessToken)
    : await getCanvaConnectionByToken(connectionToken ?? "");
  if (!connection) {
    return unauthorizedResponse(
      c,
      accessToken ? "canva_access_token_invalid" : "canva_connection_not_found",
      accessToken
        ? "Hyperlocalise access token is invalid or expired."
        : "Canva connection token is invalid.",
    );
  }

  if (!connection.enabled) {
    return forbiddenResponse(c, "canva_connection_disabled", "This Canva connection is disabled.");
  }

  try {
    await assertApiKeyUsableForCanva({
      organizationId: connection.organizationId,
      apiKeyId: connection.apiKeyId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "canva_api_key_not_found";
    if (message === "canva_api_key_missing_permissions") {
      return forbiddenResponse(
        c,
        message,
        "The API key backing this Canva connection is missing required permissions.",
      );
    }
    return unauthorizedResponse(
      c,
      "canva_api_key_not_found",
      "The API key backing this Canva connection is no longer valid.",
    );
  }

  c.set("canvaConnection", {
    id: connection.id,
    userId: "userId" in connection ? connection.userId : null,
    organizationId: connection.organizationId,
    apiKeyId: connection.apiKeyId,
    projectId: connection.projectId,
    sourceLocale: connection.sourceLocale,
    targetLocales: connection.targetLocales ?? [],
    canvaBrandId: connection.canvaBrandId,
    enabled: connection.enabled,
  });

  await next();
});
