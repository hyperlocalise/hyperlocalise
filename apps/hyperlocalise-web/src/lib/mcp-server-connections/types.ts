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
export type McpServerTransport = "http" | "sse";
export type McpServerAuthKind = "none" | "bearer" | "headers";

export type McpServerAuthSecret = {
  bearerToken?: string;
  headers?: Record<string, string>;
};

export type McpServerConnectionSummary = {
  id: string;
  organizationId: string;
  displayName: string;
  serverUrl: string;
  transport: McpServerTransport;
  authKind: McpServerAuthKind;
  enabled: boolean;
  /** Names of the server's tools that an admin ticked. Automations may call no others. */
  allowedTools: string[];
  validationStatus: string;
  validationMessage: string | null;
  lastValidatedAt: string | null;
  maskedTokenSuffix: string;
  createdAt: string;
  updatedAt: string;
};

export type McpServerConnectionWithSecret = {
  connection: McpServerConnectionSummary;
  secret: McpServerAuthSecret;
};

export type McpServerConnectionError =
  | { code: "mcp_server_url_invalid"; message: string }
  | { code: "mcp_server_auth_required"; message: string }
  | { code: "mcp_server_connection_not_found"; message: string }
  | { code: "mcp_server_connection_decrypt_failed"; message: string }
  | { code: "mcp_server_connection_duplicate_url"; message: string }
  | { code: McpServerRequestErrorCode; message: string };

/** What went wrong while talking to the server itself. */
export type McpServerRequestErrorCode =
  | "mcp_server_unreachable"
  | "mcp_server_timeout"
  | "mcp_server_sign_in_refused"
  | "mcp_server_invalid_response";

/** A tool as the server describes it. All text is the server's own. */
export type McpServerTool = {
  name: string;
  title: string | null;
  description: string | null;
};
