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

export const mcpOauthConsentMessages = defineMessages({
  title: {
    defaultMessage: "Connect {clientName} to Hyperlocalise",
    id: "eoWKxkTKYj",
    description:
      "Title of the MCP consent page. clientName is the app that asks for access, such as Claude",
  },
  unnamedTitle: {
    defaultMessage: "Connect an app to Hyperlocalise",
    id: "Aoy0KvANR5",
    description: "Title of the MCP consent page when the app that asks for access gave no name",
  },
  description: {
    defaultMessage:
      "This app wants to work in your workspace as you. Allow it only if you started this yourself.",
    id: "eAJ102LjmA",
    description: "Description on the MCP consent page",
  },
  missingRequest: {
    defaultMessage:
      "This sign-in request is missing or has expired. Go back to your app and connect to Hyperlocalise again.",
    id: "7lxjkDlqK0",
    description: "Shown on the MCP consent page when the sign-in request cannot be read",
  },
  workspaceLabel: {
    defaultMessage: "Workspace",
    id: "6gXRBNi6fP",
    description: "Label for the workspace picker on the MCP consent page",
  },
  singleWorkspaceLabel: {
    defaultMessage: "Connecting to",
    id: "WbLYn4ZWX7",
    description: "Label above the only workspace available on the MCP consent page",
  },
  noWorkspaces: {
    defaultMessage:
      "You have no workspace that this app can connect to. Ask a workspace admin for access, then connect again.",
    id: "EdD4PoUlt2",
    description: "Empty state on the MCP consent page when the person has no workspace to connect",
  },
  goBack: {
    defaultMessage: "Go back to {host}",
    id: "X6Uk6z690v",
    description:
      "Button on the MCP consent page when there is no workspace to connect. host is the address of the app, such as claude.ai",
  },
  permissionsTitle: {
    defaultMessage: "The app will be able to",
    id: "NuxjmiafNP",
    description: "Heading for the list of what an MCP app can do after approval",
  },
  permissionRead: {
    defaultMessage: "See the projects, files and translations you can open",
    id: "SGzS0a0p35",
    description: "MCP consent permission: read workspace content",
  },
  permissionWrite: {
    defaultMessage: "Make changes for you, such as saving translations and creating jobs",
    id: "/9KPqovEO7",
    description: "MCP consent permission: change workspace content",
  },
  permissionAi: {
    defaultMessage: "Start AI work that uses your workspace's AI credit",
    id: "VG2egwf7dx",
    description: "MCP consent permission: start work that costs AI credit",
  },
  roleNote: {
    defaultMessage: "It works with your role and project access in the workspace you choose.",
    id: "nElzok+DZQ",
    description: "Note under the MCP consent permission list",
  },
  returnTo: {
    defaultMessage: "You will go back to {host}",
    id: "djqC+jk5Df",
    description:
      "Note under the buttons of the MCP consent page. host is the address of the app, such as claude.ai",
  },
  allow: {
    defaultMessage: "Allow access",
    id: "rYK++jC9Fx",
    description: "Approve MCP access",
  },
  deny: {
    defaultMessage: "Deny",
    id: "CSOq7MQTGm",
    description: "Deny MCP access",
  },
});
