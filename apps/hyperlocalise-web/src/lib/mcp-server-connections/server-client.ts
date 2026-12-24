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
import { createMCPClient, type ListToolsResult, type MCPClient } from "@ai-sdk/mcp";
import type { ToolSet } from "ai";

import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { createPublicHttpFetch } from "@/lib/security/public-http-fetch";

import { buildMcpServerAuthHeaders } from "./connections";
import type {
  McpServerConnectionError,
  McpServerConnectionWithSecret,
  McpServerRequestErrorCode,
  McpServerTool,
} from "./types";

/** Bounds signing in to the server and reading its list of tools, not later tool calls. */
export const MCP_SERVER_CONNECT_TIMEOUT_MS = 20_000;
const MAX_TOOL_PAGES = 20;
/** Model providers accept only these characters, and up to 64 of them. */
const MODEL_TOOL_NAME_MAX_LENGTH = 64;

const ERROR_MESSAGES: Record<McpServerRequestErrorCode, string> = {
  mcp_server_unreachable: "The MCP server could not be reached. Check its URL and that it is up.",
  mcp_server_timeout: "The MCP server took too long to answer.",
  mcp_server_sign_in_refused:
    "The MCP server refused the sign-in. Check its token or headers in Integrations.",
  mcp_server_invalid_response:
    "The server did not answer like an MCP server. Check its URL and transport.",
};

type ToolDefinitions = ListToolsResult["tools"];

export type McpServerSession = {
  tools: McpServerTool[];
  /** The named tools, ready for an agent. Names the server does not offer are left out. */
  toolSet: (names: readonly string[]) => ToolSet;
  close: () => Promise<void>;
};

/** Sign in to a customer's MCP server and read which tools it offers. Always `close` the session. */
export async function openMcpServerSession(
  input: McpServerConnectionWithSecret & {
    signal?: AbortSignal;
    /** Replaces the network in tests. */
    publicFetch?: ReturnType<typeof createPublicHttpFetch>;
  },
): Promise<Result<McpServerSession, McpServerConnectionError>> {
  const { connection, secret } = input;
  const timeout = AbortSignal.timeout(MCP_SERVER_CONNECT_TIMEOUT_MS);
  const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
  const publicFetch = input.publicFetch ?? createPublicHttpFetch();

  // The client tries more than one protocol version and wraps its errors, so what the server
  // answered last says best why it failed.
  let lastAnswer: "none" | "network_error" | number = "none";
  let client: MCPClient | null = null;

  const close = async () => {
    await client?.close().catch(() => undefined);
    await publicFetch.close().catch(() => undefined);
  };

  try {
    client = await createMCPClient({
      clientName: "hyperlocalise",
      transport: {
        type: connection.transport,
        url: connection.serverUrl,
        headers: buildMcpServerAuthHeaders({ authKind: connection.authKind, secret }),
        fetch: async (url, init) => {
          // Over HTTP the client also asks for a stream of notices, which a server may refuse.
          const counts = connection.transport === "sse" || init?.method === "POST";
          try {
            const response = await publicFetch.fetch(url instanceof Request ? url.url : url, init);
            if (counts) lastAnswer = response.status;
            return response;
          } catch (error) {
            if (counts) lastAnswer = "network_error";
            throw error;
          }
        },
      },
      initializationOptions: { signal, timeout: MCP_SERVER_CONNECT_TIMEOUT_MS },
    });
    const definitions = await listToolDefinitions(client, signal);
    const connected = client;
    return ok({
      tools: definitions.map(serializeTool),
      toolSet: (names) => buildToolSet(connected, definitions, names),
      close,
    });
  } catch {
    await close();
    const code = requestErrorCode(signal.aborted, lastAnswer);
    return err({ code, message: ERROR_MESSAGES[code] });
  }
}

/** The tools a server offers now. */
export async function listMcpServerTools(
  input: McpServerConnectionWithSecret & { signal?: AbortSignal },
): Promise<Result<McpServerTool[], McpServerConnectionError>> {
  const session = await openMcpServerSession(input);
  if (isErr(session)) {
    return session;
  }
  await session.value.close();
  return ok(session.value.tools);
}

function requestErrorCode(
  aborted: boolean,
  lastAnswer: "none" | "network_error" | number,
): McpServerRequestErrorCode {
  if (aborted) return "mcp_server_timeout";
  if (lastAnswer === "network_error") return "mcp_server_unreachable";
  if (lastAnswer === 401 || lastAnswer === 403) return "mcp_server_sign_in_refused";
  if (typeof lastAnswer === "number" && lastAnswer >= 500) return "mcp_server_unreachable";
  return "mcp_server_invalid_response";
}

async function listToolDefinitions(
  client: MCPClient,
  signal: AbortSignal,
): Promise<ToolDefinitions> {
  const definitions = new Map<string, ToolDefinitions[number]>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_TOOL_PAGES; page += 1) {
    const result = await client.listTools({
      ...(cursor ? { params: { cursor } } : {}),
      options: { signal },
    });
    for (const tool of result.tools) definitions.set(tool.name, tool);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return [...definitions.values()];
}

function serializeTool(tool: ToolDefinitions[number]): McpServerTool {
  return {
    name: tool.name,
    title: tool.title?.trim() || tool.annotations?.title?.trim() || null,
    description: tool.description?.trim() || null,
  };
}

function buildToolSet(
  client: MCPClient,
  definitions: ToolDefinitions,
  names: readonly string[],
): ToolSet {
  const allowed = definitions.filter((tool) => names.includes(tool.name));
  const built = client.toolsFromDefinitions({ tools: allowed });
  const toolSet: ToolSet = {};
  for (const { name } of allowed) {
    toolSet[modelToolName(name, toolSet)] = built[name];
  }
  return toolSet;
}

/** Servers may use dots and slashes in names. The tool still calls the server by its own name. */
function modelToolName(name: string, taken: ToolSet): string {
  const base = name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, MODEL_TOOL_NAME_MAX_LENGTH);
  let candidate = base;
  for (let suffix = 2; candidate in taken; suffix += 1) {
    candidate = `${base.slice(0, MODEL_TOOL_NAME_MAX_LENGTH - 4)}_${suffix}`;
  }
  return candidate;
}
