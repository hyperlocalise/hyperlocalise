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
import { cookies } from "next/headers";

import { MCP_AUTH_REQUEST_COOKIE } from "@/api/auth/mcp";
import {
  listMcpConsentWorkspaces,
  mcpAuthorizationQuerySchema,
  mcpSignedRequestPath,
  readSignedMcpRequest,
} from "@/api/auth/mcp-consent";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { McpOauthConsentContent } from "./mcp-oauth-consent-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "connectMcpOauth");
}

export default async function McpOauthConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // A vendor in the open workspace may still connect another one. The list leaves out every
  // workspace where they are a vendor.
  const auth = await requireAppAuthContext({ allowVendor: true });
  const query = mcpAuthorizationQuerySchema.safeParse(await searchParams);
  const token = (await cookies()).get(MCP_AUTH_REQUEST_COOKIE)?.value;
  const request = query.success ? readSignedMcpRequest(token, query.data) : null;

  return (
    <McpOauthConsentContent
      request={
        request && {
          clientName: request.clientName?.trim() || null,
          returnHost: new URL(request.redirectUri).host,
          allowAction: mcpSignedRequestPath("/mcp/consent", request),
          denyAction: mcpSignedRequestPath("/mcp/deny", request),
        }
      }
      workspaces={
        request
          ? await listMcpConsentWorkspaces({
              userId: auth.user.localUserId,
              organizationSlug: request.organizationSlug,
            })
          : []
      }
      defaultOrganizationId={auth.organization.localOrganizationId}
    />
  );
}
