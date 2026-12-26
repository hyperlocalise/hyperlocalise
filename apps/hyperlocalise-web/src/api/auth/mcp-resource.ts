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

/** Paths under the MCP endpoint that serve the same server, kept for older clients. */
const MCP_ENDPOINT_ALIASES = ["/sse", "/message"];

/**
 * The one address MCP tokens are issued for (RFC 8707). Protected-resource metadata names it, and
 * every authorization code and session is tied to it. `apiBasePath` is empty when served at `/mcp`.
 */
export function canonicalMcpResource(requestUrl: string, apiBasePath: string): string {
  return `${new URL(requestUrl).origin}${apiBasePath}/mcp`;
}

/** Whether a `resource` sent by a client means this MCP server. */
export function isCanonicalMcpResource(requested: string, canonical: string): boolean {
  // RFC 8707 forbids a fragment, and `URL` hides an empty one.
  if (!URL.canParse(requested) || requested.includes("#")) {
    return false;
  }

  const url = new URL(requested);
  if (url.search || url.username || url.password) {
    return false;
  }

  const address = `${url.origin}${url.pathname.replace(/\/$/, "")}`;
  return (
    address === canonical ||
    MCP_ENDPOINT_ALIASES.some((alias) => address === `${canonical}${alias}`)
  );
}
