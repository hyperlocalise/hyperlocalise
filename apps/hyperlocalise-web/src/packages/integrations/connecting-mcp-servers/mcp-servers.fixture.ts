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
import type { McpServerTool } from "./mcp-server-allowed-tools";
import type { McpServerConnection } from "./mcp-server-connection-panel";

export const termBankFixture: McpServerConnection = {
  id: "term-bank",
  displayName: "Term bank",
  serverUrl: "https://terms.example.com/mcp",
  transport: "http",
  authKind: "bearer",
  maskedTokenSuffix: "••••wxyz",
};

export const mcpServerToolsFixture: McpServerTool[] = [
  {
    name: "terms.search",
    title: "Search terms",
    description: "Finds terms in every language of the term bank, with their status.",
  },
  {
    name: "terms.suggest",
    title: "Suggest a term",
    description: "Adds a term that a terminologist still has to approve.",
  },
  { name: "terms.delete", title: "Delete a term", description: "Removes a term for good." },
  { name: "list_languages", title: null, description: null },
];
