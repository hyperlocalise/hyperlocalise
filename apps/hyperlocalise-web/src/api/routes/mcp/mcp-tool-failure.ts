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
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { mcpToolError } from "@/api/routes/mcp/mcp-tool-result";
import { createLogger, serializeErrorForLog } from "@/lib/log";

const log = createLogger("mcp-tools");

/** An error that nobody planned for: the log gets it, and the caller only learns to try again. */
export function mcpUnexpectedToolError(tool: string, error: unknown) {
  log.error({ tool, error: serializeErrorForLog(error) }, "mcp tool failed");
  return mcpToolError("internal_error", "Something went wrong. Try again.");
}

/**
 * Makes every tool registered from here on answer an unexpected error with `internal_error`. The
 * SDK would send the error's own message, which for a failed query is its SQL.
 */
export function hideUnexpectedToolErrors(server: McpServer) {
  const registerTool = server.registerTool.bind(server) as (
    name: string,
    config: object,
    handler: (...args: unknown[]) => unknown,
  ) => unknown;
  server.registerTool = ((name: string, config: object, handler: (...args: unknown[]) => unknown) =>
    registerTool(name, config, async (...args) => {
      try {
        return await handler(...args);
      } catch (error) {
        return mcpUnexpectedToolError(name, error);
      }
    })) as typeof server.registerTool;
}
