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
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";

import { parseMcpAuthorizationRequest, type McpAuthorizationRequestPayload } from "@/api/auth/mcp";
import { db, schema } from "@/lib/database/client";
import { excludeReplacingWorkosMembershipSql } from "@/lib/workos/constants";
import { membershipIsNotVendor } from "@/lib/workos/vendor-membership";

export const mcpAuthorizationQuerySchema = z.object({
  response_type: z.literal("code"),
  client_id: z.string().min(1).max(2048),
  redirect_uri: z.url().max(2048),
  code_challenge: z.string().min(32).max(128),
  code_challenge_method: z.literal("S256"),
  scope: z.string().max(128).optional().default("mcp"),
  resource: z.string().max(2048).optional(),
  state: z.string().max(128).optional(),
  organizationSlug: z.string().max(128).optional(),
});

export type McpAuthorizationQuery = z.infer<typeof mcpAuthorizationQuerySchema>;

type SignedAuthRequest = Omit<McpAuthorizationRequestPayload, "expiresAt" | "nonce">;

/** The query that carries a signed request between the sign-in, consent and callback pages. */
function signedRequestQuery(
  request: SignedAuthRequest,
): Record<keyof McpAuthorizationQuery, string | undefined> {
  return {
    response_type: "code",
    client_id: request.clientId,
    redirect_uri: request.redirectUri,
    code_challenge: request.codeChallenge,
    code_challenge_method: request.codeChallengeMethod,
    scope: request.scope,
    resource: request.resource,
    state: request.state,
    organizationSlug: request.organizationSlug,
  };
}

/** `path` with the query of a signed request. */
export function mcpSignedRequestPath(path: string, request: SignedAuthRequest) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(signedRequestQuery(request))) {
    if (value !== undefined) {
      params.set(key, value);
    }
  }
  return `${path}?${params}`;
}

/**
 * The request the person started, from its signed cookie. Null when the cookie is missing or
 * expired, or when any field in the URL differs from it. Callers must use the returned values and
 * never the URL's.
 */
export function readSignedMcpRequest(token: string | undefined, query: McpAuthorizationQuery) {
  const request = token ? parseMcpAuthorizationRequest(token) : null;
  if (!request) {
    return null;
  }

  const signed = signedRequestQuery(request);
  const matches = (Object.keys(signed) as (keyof typeof signed)[]).every(
    (key) => signed[key] === query[key],
  );
  return matches ? request : null;
}

export type McpConsentWorkspace = {
  organizationId: string;
  organizationName: string;
};

/**
 * The workspaces the person may connect an MCP client to: every active one they belong to, except
 * where they are a vendor, because MCP never acts for one (`vendor-access.ts`). A request that
 * names a workspace gets only that one. Resolve the session first, which brings memberships up to
 * date with WorkOS.
 */
export async function listMcpConsentWorkspaces(input: {
  userId: string;
  organizationSlug?: string;
}): Promise<McpConsentWorkspace[]> {
  return db
    .select({
      organizationId: schema.organizations.id,
      organizationName: schema.organizations.name,
    })
    .from(schema.organizationMemberships)
    .innerJoin(
      schema.organizations,
      eq(schema.organizationMemberships.organizationId, schema.organizations.id),
    )
    .where(
      and(
        eq(schema.organizationMemberships.userId, input.userId),
        eq(schema.organizations.lifecycleStatus, "active"),
        isNotNull(schema.organizationMemberships.workosMembershipId),
        excludeReplacingWorkosMembershipSql(schema.organizationMemberships.workosMembershipId),
        membershipIsNotVendor,
        input.organizationSlug === undefined
          ? undefined
          : eq(schema.organizations.slug, input.organizationSlug),
      ),
    )
    .orderBy(asc(schema.organizations.name));
}
