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
  createMcpHandler,
  isLegacyRequest,
  PROTOCOL_VERSION_META_KEY,
  readRequestBody,
  WebStandardStreamableHTTPServerTransport,
  type McpServer,
} from "@modelcontextprotocol/server";
import type { RequestLogger } from "evlog";

import { createLogger, serializeErrorForLog } from "@/lib/log";
import { safeLogText } from "@/lib/safe-error-log-fields";

const log = createLogger("mcp-transport");

/** Clients send these, so anything that does not look like a version or a method stays out of the log. */
const VERSION_PATTERN = /^[\w.-]{1,32}$/;
const METHOD_PATTERN = /^[\w/-]{1,64}$/;

type McpRequestOptions = {
  createServer: () => Promise<McpServer>;
  maxBodyBytes: number;
  /** The request's own log line, which gets the version, the method and why it was refused. */
  log: Pick<RequestLogger, "set">;
};

/**
 * Answers one MCP request. Clients on version 2026-07-28 or later describe themselves in every
 * request; older ones start with `initialize`. Both get the same tools.
 */
export async function serveMcpRequest(
  request: Request,
  options: McpRequestOptions,
): Promise<Response> {
  const read = await readRequestBody(request, options.maxBodyBytes);
  const body = read.tooLarge ? undefined : parseJson(read.text);
  options.log.set({
    mcpProtocolVersion: loggable(requestedVersion(request, body), VERSION_PATTERN),
    mcpMethod: loggable(field(body, "method"), METHOD_PATTERN),
  });

  const response = read.tooLarge
    ? jsonRpcError(413, "Payload Too Large")
    : await answer(request, read.text, body, options);
  if (response.status >= 400) {
    options.log.set(await readJsonRpcError(response));
  }
  return response;
}

async function answer(
  request: Request,
  text: string,
  body: unknown,
  { createServer }: McpRequestOptions,
): Promise<Response> {
  if (body === undefined) {
    // Not JSON. The transport for older clients has the answer; its body was read above.
    const { url, method, headers } = request;
    return serveOlderClient(new Request(url, { method, headers, body: text }), body, createServer);
  }
  // `initialize` only exists for older clients. The library would refuse one that names a newer
  // version in its header, although it can agree on an older version.
  if (field(body, "method") === "initialize" || (await isLegacyRequest(request, body))) {
    return serveOlderClient(request, body, createServer);
  }
  return serveNewerClient(request, body, createServer);
}

async function serveNewerClient(
  request: Request,
  parsedBody: unknown,
  createServer: McpRequestOptions["createServer"],
) {
  let failure: Error | undefined;
  const handler = createMcpHandler(createServer, {
    legacy: "reject",
    onerror: (error) => {
      failure = error;
    },
  });
  const response = await handler.fetch(request, { parsedBody });
  if (response.status >= 500) {
    // The handler answers "Internal server error" and keeps the reason to itself.
    log.error({ error: serializeErrorForLog(failure) }, "mcp request failed");
  }
  return response;
}

/**
 * Answers in JSON, as this server always has. `createMcpHandler` can also serve older clients, but
 * only with event streams.
 */
async function serveOlderClient(
  request: Request,
  parsedBody: unknown,
  createServer: McpRequestOptions["createServer"],
) {
  const server = await createServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request, { parsedBody });
  } finally {
    await server.close();
  }
}

/** The version a client asks for: in `initialize`, in the header, or in a newer client's `_meta`. */
function requestedVersion(request: Request, body: unknown) {
  const params = field(body, "params");
  return (
    (field(body, "method") === "initialize" ? field(params, "protocolVersion") : undefined) ??
    request.headers.get("mcp-protocol-version") ??
    field(field(params, "_meta"), PROTOCOL_VERSION_META_KEY)
  );
}

function loggable(value: unknown, pattern: RegExp) {
  if (value === undefined || value === null) {
    return undefined;
  }
  return typeof value === "string" && pattern.test(value) ? value : "invalid";
}

async function readJsonRpcError(response: Response) {
  const error = field(parseJson(await response.clone().text()), "error");
  const code = field(error, "code");
  const message = field(error, "message");
  return {
    ...(typeof code === "number" ? { mcpErrorCode: code } : {}),
    ...(typeof message === "string" ? { mcpError: safeLogText(message) } : {}),
  };
}

function jsonRpcError(status: number, message: string) {
  return Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}
