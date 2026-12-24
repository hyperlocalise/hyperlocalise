"use client";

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
import { defineMessages } from "react-intl";

export const mcpServerAllowedToolsMessages = defineMessages({
  chooseTools: {
    defaultMessage: "Choose tools",
    id: "0B/xiHXiDM",
    description: "Button that opens the list of an MCP server's tools, so an admin can allow some",
  },
  noneAllowed: {
    defaultMessage: "No tools allowed yet, so automations can’t use this server.",
    id: "BBI5kzFGdf",
    description: "Warning on an MCP server for which an admin has not allowed any tool",
  },
  allowedCount: {
    defaultMessage: "{count, plural, one {# tool allowed} other {# tools allowed}}",
    id: "oDCRvZP4ld",
    description: "How many of an MCP server's tools automations may call",
  },
  legend: {
    defaultMessage: "Tools automations may use",
    id: "jK1+8mfpHj",
    description: "Name of the group of checkboxes, one for each tool of an MCP server",
  },
  hint: {
    defaultMessage:
      "Automations can call only the tools you tick. Some tools change data on the server.",
    id: "hY4c35pQYh",
    description: "Explains the checkboxes for an MCP server's tools",
  },
  noTools: {
    defaultMessage: "This server offers no tools.",
    id: "hZG95thiwV",
    description: "Shown when an MCP server answered with an empty list of tools",
  },
  loading: {
    defaultMessage: "Loading tools from the server",
    id: "s1mwIJZNDI",
    description: "Read by screen readers while the list of an MCP server's tools loads",
  },
  save: {
    defaultMessage: "Save tools",
    id: "WCdmZQVaxK",
    description: "Button that saves which tools of an MCP server automations may call",
  },
  saved: {
    defaultMessage: "Allowed tools saved.",
    id: "yUTDkVwckE",
    description: "Toast after saving which tools of an MCP server automations may call",
  },
  saveFailed: {
    defaultMessage: "Couldn’t save the allowed tools.",
    id: "5Y3mCo+vPW",
    description: "Toast when saving which tools of an MCP server automations may call fails",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "ta9Upw+G5/",
    description: "Button that asks an MCP server for its tools once more",
  },
  loadFailedTitle: {
    defaultMessage: "Couldn’t load the tools",
    id: "o8Krt490jb",
    description: "Title of the error when an MCP server's tools can't be listed",
  },
  loadFailed: {
    defaultMessage: "Something went wrong. Try again in a moment.",
    id: "mDSQxQU9nk",
    description: "Reason shown when an MCP server's tools can't be listed and the cause is unknown",
  },
  unreachable: {
    defaultMessage:
      "The server could not be reached. Check that it is up and that the URL is right.",
    id: "R/hNAJFGxo",
    description: "Reason shown when an MCP server can't be reached",
  },
  timeout: {
    defaultMessage: "The server took too long to answer.",
    id: "5IugTfZy1N",
    description: "Reason shown when an MCP server doesn't answer in time",
  },
  signInRefused: {
    defaultMessage:
      "The server refused the sign-in. Delete this connection and add it again with a valid token or headers.",
    id: "669HQJIAm0",
    description: "Reason shown when an MCP server refuses the stored token or headers",
  },
  invalidResponse: {
    defaultMessage:
      "The server did not answer like an MCP server. Check that the URL and transport are right.",
    id: "Q3lORhgm3B",
    description: "Reason shown when the address of an MCP server doesn't lead to an MCP server",
  },
});
