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
import { describe, expect, it } from "vite-plus/test";

import { canonicalMcpResource, isCanonicalMcpResource } from "./mcp-resource";

const canonical = "https://www.hyperlocalise.com/mcp";

describe("canonicalMcpResource", () => {
  it("names the endpoint without the request's path or query", () => {
    expect(canonicalMcpResource("https://www.hyperlocalise.com/mcp/token?a=b", "")).toBe(canonical);
    expect(canonicalMcpResource("http://localhost:3000/x", "/api")).toBe(
      "http://localhost:3000/api/mcp",
    );
  });
});

describe("isCanonicalMcpResource", () => {
  it.each([
    canonical,
    `${canonical}/`,
    "HTTPS://WWW.Hyperlocalise.com:443/mcp",
    `${canonical}/sse`,
    `${canonical}/message`,
  ])("accepts %s", (resource) => {
    expect(isCanonicalMcpResource(resource, canonical)).toBe(true);
  });

  it.each([
    "https://hyperlocalise.com/mcp",
    "http://www.hyperlocalise.com/mcp",
    "https://www.hyperlocalise.com",
    "https://www.hyperlocalise.com/api/v1",
    "https://www.hyperlocalise.com/MCP",
    `${canonical}/token`,
    `${canonical}#`,
    `${canonical}#fragment`,
    `${canonical}?tenant=a`,
    "https://user@www.hyperlocalise.com/mcp",
    "https://www.hyperlocalise.com.attacker.example/mcp",
    "not a url",
  ])("refuses %s", (resource) => {
    expect(isCanonicalMcpResource(resource, canonical)).toBe(false);
  });
});
