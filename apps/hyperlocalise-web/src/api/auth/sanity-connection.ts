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
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";

import { forbiddenResponse, unauthorizedResponse } from "@/api/response.schema";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { isErr } from "@/lib/primitives/result/results";
import {
  resolveSanityConnectionForApiKey,
  type SanityApiKeyConnectionError,
} from "@/lib/sanity/connections";

export type SanityConnectionVariables = {
  sanityConnection: {
    id: string;
    organizationId: string;
    apiKeyId: string;
    enabled: boolean;
  };
};

const API_KEY_HEADER = "x-hyperlocalise-api-key";

function apiKeyErrorResponse(c: Context, error: SanityApiKeyConnectionError) {
  switch (error.code) {
    case "sanity_api_key_invalid":
      return unauthorizedResponse(
        c,
        error.code,
        "Hyperlocalise API key is invalid or has been revoked.",
      );
    case "sanity_api_key_missing_permissions":
      return forbiddenResponse(
        c,
        error.code,
        "This API key needs files:read, files:write, jobs:read, and jobs:write.",
      );
    case "sanity_workspace_archived":
      return forbiddenResponse(c, error.code, "This workspace has been archived.");
    case "sanity_connection_disabled":
      return forbiddenResponse(c, error.code, "This Sanity connection is disabled.");
    default:
      return assertNever(error);
  }
}

export const sanityConnectionAuthMiddleware = createMiddleware<{
  Variables: SanityConnectionVariables;
}>(async (c, next) => {
  const apiKey = c.req.header(API_KEY_HEADER)?.trim();
  if (!apiKey) {
    return unauthorizedResponse(
      c,
      "sanity_api_key_required",
      "A Hyperlocalise API key is required.",
    );
  }

  const resolved = await resolveSanityConnectionForApiKey(apiKey);
  if (isErr(resolved)) {
    return apiKeyErrorResponse(c, resolved.error);
  }

  c.set("sanityConnection", {
    id: resolved.value.id,
    organizationId: resolved.value.organizationId,
    apiKeyId: resolved.value.apiKeyId,
    enabled: resolved.value.enabled,
  });

  await next();
});
