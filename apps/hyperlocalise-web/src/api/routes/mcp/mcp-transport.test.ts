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
import {
  Client as NewClient,
  StreamableHTTPClientTransport as NewClientTransport,
} from "@modelcontextprotocol/client";
import { Client as OldClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as OldClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { McpServer } from "@modelcontextprotocol/server";
import type { DrainContext, WideEvent } from "evlog";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { generateMcpToken, hashMcpToken } from "@/api/auth/mcp";
import { createMcpTestApp } from "@/api/routes/mcp/mcp.fixture";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { configureLoggerForTest } from "@/lib/log";

const NEW_VERSION = "2026-07-28";
const OLD_VERSION = "2025-11-25";
const MCP_URL = "http://localhost/mcp";
const CLIENT_INFO = { name: "mcp-transport-test", version: "1.0.0" };

const app = createMcpTestApp();
const auth = createAuthTestFixture();
const events: WideEvent[] = [];

beforeEach(() => {
  events.length = 0;
  configureLoggerForTest({
    silent: true,
    drain: (context: DrainContext) => {
      events.push(context.event);
    },
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  configureLoggerForTest({});
  await auth.cleanup();
});

/** The headers of a client that is signed in. */
async function signIn() {
  const headers = await auth.authHeadersFor(auth.createWorkosIdentityWithRole("admin"));
  const context = globalThis.__testApiAuthContext;
  if (!context) throw new Error("expected test auth context");
  const accessToken = generateMcpToken();
  await db.insert(schema.mcpSessions).values({
    userId: context.user.localUserId,
    organizationId: context.organization.localOrganizationId,
    scope: "mcp",
    accessTokenHash: hashMcpToken(accessToken),
    refreshTokenHash: hashMcpToken(generateMcpToken()),
    expiresAt: new Date(Date.now() + 60_000),
    refreshExpiresAt: new Date(Date.now() + 120_000),
  });
  return { ...headers, authorization: `Bearer ${accessToken}` };
}

/** Sends one message as it is, and returns the answer with the request's log line. */
async function post(body: unknown, headers: Record<string, string> = {}) {
  const response = await app.request(MCP_URL, {
    method: "POST",
    headers: {
      ...(await signIn()),
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { response, line: events.find((event) => "path" in event) };
}

function message(method: string, params: Record<string, unknown> = {}) {
  return { jsonrpc: "2.0", id: 1, method, params };
}

/** A message as a client of this version sends it: described in the message and in its headers. */
function newMessage(method: string, version = NEW_VERSION, params: Record<string, unknown> = {}) {
  return [
    message(method, {
      ...params,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": version,
        "io.modelcontextprotocol/clientInfo": CLIENT_INFO,
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    }),
    { "mcp-protocol-version": version, "mcp-method": method },
  ] as const;
}

describe("MCP clients", () => {
  function connection(headers: Record<string, string>) {
    const statuses: number[] = [];
    return {
      statuses,
      options: {
        requestInit: { headers },
        fetch: async (url: string | URL, init?: RequestInit) => {
          const response = await app.request(String(url), init);
          if (init?.method === "POST") statuses.push(response.status);
          return response;
        },
      },
    };
  }

  it("connects a 2026-07-28 client without a refused request", async () => {
    const { statuses, options } = connection(await signIn());
    const client = new NewClient(CLIENT_INFO, { versionNegotiation: { mode: "auto" } });
    try {
      await client.connect(new NewClientTransport(new URL(MCP_URL), options));

      expect(client.getNegotiatedProtocolVersion()).toBe(NEW_VERSION);
      expect(client.getInstructions()).toContain("Connected to the Hyperlocalise organization");
      const { tools } = await client.listTools();
      expect(tools.map(({ name }) => name)).toContain("list_projects");
      const result = await client.callTool({ name: "list_projects", arguments: { limit: 1 } });
      expect(result.isError).toBeFalsy();
      expect(statuses.filter((status) => status >= 400)).toEqual([]);
    } finally {
      await client.close();
    }
  });

  it("gives an older client the same tools", async () => {
    const headers = await signIn();
    const newClient = new NewClient(CLIENT_INFO, { versionNegotiation: { mode: "auto" } });
    const oldClient = new OldClient(CLIENT_INFO);
    const { statuses, options } = connection(headers);
    try {
      await newClient.connect(
        new NewClientTransport(new URL(MCP_URL), connection(headers).options),
      );
      await oldClient.connect(new OldClientTransport(new URL(MCP_URL), options));

      const names = (list: { tools: { name: string }[] }) => list.tools.map(({ name }) => name);
      expect(names(await oldClient.listTools())).toEqual(names(await newClient.listTools()));
      const result = await oldClient.callTool({ name: "list_projects", arguments: { limit: 1 } });
      expect(result.isError).toBeFalsy();
      expect(statuses.filter((status) => status >= 400)).toEqual([]);
    } finally {
      await newClient.close();
      await oldClient.close();
    }
  });

  it("agrees on an older version with a client that sends initialize for the new one", async () => {
    const { response } = await post(
      message("initialize", {
        protocolVersion: NEW_VERSION,
        capabilities: {},
        clientInfo: CLIENT_INFO,
      }),
      { "mcp-protocol-version": NEW_VERSION },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ result: { protocolVersion: OLD_VERSION } });
  });

  // The server is gone after each answer, so a stream would only stay open for nothing.
  it("ends a stream that waits for changed tools at once", async () => {
    const { response } = await post(
      ...newMessage("subscriptions/listen", NEW_VERSION, {
        notifications: { toolsListChanged: true },
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("notifications/subscriptions/acknowledged");
  });

  it("closes the server after a 2026-07-28 request", async () => {
    const connect = vi.spyOn(McpServer.prototype, "connect");
    const { response } = await post(...newMessage("tools/list"));

    expect(response.status).toBe(200);
    expect(connect).toHaveBeenCalledOnce();
    const { server } = connect.mock.contexts[0] as McpServer;
    await vi.waitFor(() => expect(server.transport).toBeUndefined());
  });
});

describe("the log line of an MCP request", () => {
  it("has the version and the method of a request that worked", async () => {
    const { line } = await post(...newMessage("tools/list"));

    expect(line).toMatchObject({
      status: 200,
      mcpProtocolVersion: NEW_VERSION,
      mcpMethod: "tools/list",
    });
    expect(line).not.toHaveProperty("mcpError");
  });

  it("has the version an older client asks for in initialize", async () => {
    const { line } = await post(
      message("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: CLIENT_INFO,
      }),
    );

    expect(line).toMatchObject({ mcpProtocolVersion: "2025-06-18", mcpMethod: "initialize" });
  });

  it("says why a version we do not have was refused", async () => {
    const { response, line } = await post(...newMessage("server/discover", "2099-01-01"));

    expect(response.status).toBe(400);
    expect(line).toMatchObject({
      level: "warn",
      status: 400,
      mcpProtocolVersion: "2099-01-01",
      mcpMethod: "server/discover",
      mcpErrorCode: -32022,
      mcpError: expect.stringContaining("nsupported protocol version"),
    });
  });

  it("says why an older client's version was refused", async () => {
    const { response, line } = await post(message("tools/list"), {
      "mcp-protocol-version": "2020-01-01",
    });

    expect(response.status).toBe(400);
    expect(line).toMatchObject({
      mcpProtocolVersion: "2020-01-01",
      mcpErrorCode: -32000,
      mcpError: expect.stringContaining("Unsupported protocol version"),
    });
  });

  it("says that a message was not JSON, without its text", async () => {
    const { response, line } = await post("{ Anna's text");

    expect(response.status).toBe(400);
    expect(line).toMatchObject({ mcpErrorCode: -32700 });
    expect(JSON.stringify(events)).not.toContain("Anna");
  });

  it("leaves out a method that is free text, and the arguments of a tool", async () => {
    await post(message("Anna's method", { name: "list_projects", arguments: { q: "Anna" } }));

    expect(events.find((event) => "path" in event)).toMatchObject({ mcpMethod: "invalid" });
    expect(JSON.stringify(events)).not.toContain("Anna");
  });
});
