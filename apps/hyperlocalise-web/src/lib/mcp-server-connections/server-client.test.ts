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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { isErr } from "@/lib/primitives/result/results";

import { openMcpServerSession } from "./server-client";
import type { McpServerConnectionWithSecret } from "./types";

type RpcRequest = {
  id?: number;
  method: string;
  params?: { cursor?: string; name?: string; arguments?: unknown };
};

const TOOLS = [
  { name: "search_terms", title: "Search terms", description: "Finds terms." },
  { name: "terms.delete", description: "Deletes a term." },
  { name: "terms/delete" },
];

const calls: RpcRequest[] = [];
const headersSeen: Array<string | null> = [];
let answer: (request: RpcRequest) => Response | Promise<Response>;

/** Two pages of tools, over the protocol version most servers speak. */
function termServer(request: RpcRequest): Response {
  const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id: request.id, result });
  switch (request.method) {
    case "initialize":
      return reply({
        protocolVersion: "2025-11-25",
        capabilities: { tools: {} },
        serverInfo: { name: "terms", version: "1" },
      });
    case "notifications/initialized":
      return new Response(null, { status: 202 });
    case "tools/list": {
      const inputSchema = { type: "object", properties: {} };
      const second = request.params?.cursor === "2";
      const tools = (second ? TOOLS.slice(2) : TOOLS.slice(0, 2)).map((tool) => ({
        ...tool,
        inputSchema,
      }));
      return reply({ tools, ...(second ? {} : { nextCursor: "2" }) });
    }
    case "tools/call":
      return reply({ content: [{ type: "text", text: `ran ${request.params?.name}` }] });
    default:
      return Response.json({
        jsonrpc: "2.0",
        id: request.id,
        error: { code: -32601, message: "Method not found" },
      });
  }
}

const closeNetwork = vi.fn(async () => undefined);
const publicFetch = {
  fetch: async (_url: string | URL, init?: RequestInit) => {
    if (init?.method !== "POST") return new Response(null, { status: 405 });
    const request = JSON.parse(init.body as string) as RpcRequest;
    calls.push(request);
    headersSeen.push(new Headers(init.headers).get("authorization"));
    return answer(request);
  },
  close: closeNetwork,
};

function open(signal?: AbortSignal) {
  const connection = {
    displayName: "Terms",
    serverUrl: "https://terms.example.com/mcp",
    transport: "http",
    authKind: "bearer",
  } as McpServerConnectionWithSecret["connection"];
  return openMcpServerSession({
    connection,
    secret: { bearerToken: "secret-token" },
    publicFetch,
    signal,
  });
}

describe("openMcpServerSession", () => {
  beforeEach(() => {
    calls.length = 0;
    headersSeen.length = 0;
    closeNetwork.mockClear();
    answer = termServer;
  });

  it("signs in and reads every page of tools", async () => {
    const session = await open();
    if (isErr(session)) throw new Error(session.error.message);

    expect(session.value.tools).toEqual([
      { name: "search_terms", title: "Search terms", description: "Finds terms." },
      { name: "terms.delete", title: null, description: "Deletes a term." },
      { name: "terms/delete", title: null, description: null },
    ]);
    expect(new Set(headersSeen)).toEqual(new Set(["Bearer secret-token"]));
    await session.value.close();
    expect(closeNetwork).toHaveBeenCalledOnce();
  });

  it("gives an agent only the named tools, under names that models accept", async () => {
    const session = await open();
    if (isErr(session)) throw new Error(session.error.message);

    expect(Object.keys(session.value.toolSet([]))).toEqual([]);
    expect(Object.keys(session.value.toolSet(["search_terms", "not_offered"]))).toEqual([
      "search_terms",
    ]);

    const toolSet = session.value.toolSet(["terms.delete", "terms/delete"]);
    expect(Object.keys(toolSet)).toEqual(["terms_delete", "terms_delete_2"]);
    await toolSet.terms_delete_2.execute?.({}, { toolCallId: "1", messages: [], context: {} });
    expect(calls.at(-1)).toMatchObject({
      method: "tools/call",
      params: { name: "terms/delete" },
    });
  });

  it.each([
    ["a refused sign-in", () => new Response("no", { status: 401 }), "mcp_server_sign_in_refused"],
    ["a server error", () => new Response("no", { status: 503 }), "mcp_server_unreachable"],
    ["a web page", () => new Response("<html>"), "mcp_server_invalid_response"],
    ["a wrong path", () => new Response("no", { status: 404 }), "mcp_server_invalid_response"],
    [
      "no connection",
      () => Promise.reject(new TypeError("fetch failed")),
      "mcp_server_unreachable",
    ],
  ])("names the reason for %s", async (_name, response, code) => {
    answer = response;
    expect(await open()).toMatchObject({ ok: false, error: { code } });
    expect(closeNetwork).toHaveBeenCalledOnce();
  });

  it("gives up when the caller does", async () => {
    answer = () => new Promise(() => undefined);
    expect(await open(AbortSignal.timeout(20))).toMatchObject({
      ok: false,
      error: { code: "mcp_server_timeout" },
    });
  });
});
