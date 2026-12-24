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
import "dotenv/config";

import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  listMcpServerTools: vi.fn(),
}));

vi.mock("@/lib/mcp-server-connections/server-client", () => ({
  listMcpServerTools: mocks.listMcpServerTools,
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: mocks.resolveApiAuthContextFromSessionMock,
  };
});

import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";

const client = testClient<AppType>(createApp());
const fixture = createAuthTestFixture();

describe("mcpServerConnectionRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("creates lists and deletes an MCP server connection", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createResponse = await client.api.orgs[":organizationSlug"][
      "mcp-server-connections"
    ].$post(
      {
        param: { organizationSlug },
        json: {
          displayName: "Linear MCP",
          serverUrl: "https://mcp.linear.app/mcp",
          transport: "http",
          authKind: "bearer",
          bearerToken: "lin_api_test_token",
          enabled: true,
        },
      },
      { headers },
    );

    expect(createResponse.status).toBe(201);
    const created = await createResponse.json();
    expect(created).toMatchObject({
      mcpServerConnection: {
        displayName: "Linear MCP",
        authKind: "bearer",
      },
    });
    if (!("mcpServerConnection" in created)) {
      throw new Error("expected mcpServerConnection in create response");
    }
    expect(created.mcpServerConnection).not.toHaveProperty("bearerToken");
    expect(created.mcpServerConnection).not.toHaveProperty("ciphertext");

    const listResponse = await client.api.orgs[":organizationSlug"]["mcp-server-connections"].$get(
      { param: { organizationSlug } },
      { headers },
    );
    expect(listResponse.status).toBe(200);
    const listed = await listResponse.json();
    expect(listed).toMatchObject({
      mcpServerConnections: expect.arrayContaining([
        expect.objectContaining({ id: created.mcpServerConnection.id }),
      ]),
    });

    const deleteResponse = await client.api.orgs[":organizationSlug"]["mcp-server-connections"][
      ":connectionId"
    ].$delete(
      {
        param: {
          organizationSlug,
          connectionId: created.mcpServerConnection.id,
        },
      },
      { headers },
    );
    expect(deleteResponse.status).toBe(204);
  });

  it("rejects invalid MCP connection payloads", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const response = await client.api.orgs[":organizationSlug"]["mcp-server-connections"].$post(
      {
        param: { organizationSlug },
        json: {
          displayName: "",
          serverUrl: "not-a-url",
          transport: "http",
          authKind: "none",
          enabled: true,
        },
      },
      { headers },
    );

    expect(response.status).toBe(400);
  });

  it("lists a server's tools for admins, who choose the allowed ones", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const connections = client.api.orgs[":organizationSlug"]["mcp-server-connections"];
    const createResponse = await connections.$post(
      {
        param: { organizationSlug },
        json: {
          displayName: "Terms",
          serverUrl: "https://terms.example.com/mcp",
          transport: "http",
          enabled: true,
          authKind: "bearer",
          bearerToken: "terms-token",
        },
      },
      { headers },
    );
    const created = await createResponse.json();
    if (!("mcpServerConnection" in created)) throw new Error("expected a connection");
    const param = { organizationSlug, connectionId: created.mcpServerConnection.id };
    const connection = async () => {
      const response = await connections[":connectionId"].$get({ param }, { headers });
      const body = await response.json();
      return "mcpServerConnection" in body ? body.mcpServerConnection : null;
    };
    const tools = [{ name: "search_terms", title: null, description: "Finds terms." }];

    mocks.listMcpServerTools.mockResolvedValueOnce(ok(tools));
    const listed = await connections[":connectionId"].tools.$get({ param }, { headers });
    expect(listed.status).toBe(200);
    expect(await listed.json()).toEqual({ mcpServerTools: tools });
    expect(mocks.listMcpServerTools).toHaveBeenCalledWith(
      expect.objectContaining({ secret: { bearerToken: "terms-token", headers: undefined } }),
    );
    expect(await connection()).toMatchObject({ validationStatus: "valid", allowedTools: [] });

    const saved = await connections[":connectionId"].$patch(
      { param, json: { allowedTools: ["search_terms"] } },
      { headers },
    );
    expect(saved.status).toBe(200);
    expect(await connection()).toMatchObject({ allowedTools: ["search_terms"] });

    mocks.listMcpServerTools.mockResolvedValueOnce(
      err({ code: "mcp_server_sign_in_refused", message: "Refused." }),
    );
    const refused = await connections[":connectionId"].tools.$get({ param }, { headers });
    expect(refused.status).toBe(502);
    expect(await refused.json()).toMatchObject({ error: "mcp_server_sign_in_refused" });
    expect(await connection()).toMatchObject({
      validationStatus: "invalid",
      validationMessage: "Refused.",
      allowedTools: ["search_terms"],
    });

    mocks.listMcpServerTools.mockClear();
    const translatorHeaders = await fixture.authHeadersFor({
      ...fixture.createWorkosIdentityWithRole("translator"),
      organization: identity.organization,
    });
    for (const response of [
      await connections[":connectionId"].tools.$get({ param }, { headers: translatorHeaders }),
      await connections[":connectionId"].$patch(
        { param, json: { allowedTools: ["delete_terms"] } },
        { headers: translatorHeaders },
      ),
    ]) {
      expect(response.status).toBe(403);
    }
    expect(mocks.listMcpServerTools).not.toHaveBeenCalled();
  });
});
