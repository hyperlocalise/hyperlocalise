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
import type { IntlShape } from "@formatjs/intl";

export function getSupportPageCopy(intl: IntlShape) {
  return {
    eyebrow: intl.formatMessage({
      defaultMessage: "Help",
      id: "0bp5IqlBXr",
      description: "Eyebrow above the support page heading",
    }),
    title: intl.formatMessage({
      defaultMessage: "Support",
      id: "EXpsRoaBH7",
      description: "Heading and meta title of the support page",
    }),
    description: intl.formatMessage({
      defaultMessage:
        "Get help with your Hyperlocalise workspace, integrations, and AI assistant connections.",
      id: "edhTGHkPro",
      description: "Introduction and meta description of the support page",
    }),
    contactTitle: intl.formatMessage({
      defaultMessage: "Email us",
      id: "9detjFprJT",
      description: "Support page section heading for contacting support",
    }),
    contactBody: intl.formatMessage({
      defaultMessage:
        "Tell us your workspace name, what you were trying to do, and the exact error message if there was one.",
      id: "y7Wm321M0r",
      description: "Support page instructions on what to include in an email",
    }),
    contactSecrets: intl.formatMessage({
      defaultMessage:
        "Do not send passwords, API keys, or sign-in codes. We will never ask for them.",
      id: "gCjVpGNWx5",
      description: "Support page warning about sharing secrets",
    }),
    assistantTitle: intl.formatMessage({
      defaultMessage: "Use Hyperlocalise from an AI assistant",
      id: "wWxYKD1pOT",
      description: "Support page section heading about the MCP server",
    }),
    assistantBody: intl.formatMessage({
      defaultMessage:
        "Claude, ChatGPT, and other assistants connect to Hyperlocalise at this address:",
      id: "2wu5nAvOJA",
      description: "Support page text shown before the MCP server address",
    }),
    assistantAccess: intl.formatMessage({
      defaultMessage:
        "The assistant works with your permissions. If it cannot see a project or save a change, check your role and project access first.",
      id: "7XV6yOX8hP",
      description: "Support page tip about permissions of a connected assistant",
    }),
    assistantWorkspace: intl.formatMessage({
      defaultMessage:
        "Each connection covers one workspace. To use another workspace, disconnect, connect again, and choose it when you sign in.",
      id: "BZiy9GHbdL",
      description: "Support page tip about switching workspaces for a connected assistant",
    }),
    assistantDisconnect: intl.formatMessage({
      defaultMessage:
        "To disconnect, remove Hyperlocalise from the connector or plugin settings of your assistant.",
      id: "d+qyB/DZ2Y",
      description: "Support page tip about disconnecting an assistant",
    }),
    guidesTitle: intl.formatMessage({
      defaultMessage: "Guides and status",
      id: "ehmNmSu7e5",
      description: "Support page section heading for links",
    }),
    gettingStartedLink: intl.formatMessage({
      defaultMessage: "Get started with Hyperlocalise",
      id: "Yj5Kd6WTlP",
      description: "Support page link to the getting started guide",
    }),
    assistantGuideLink: intl.formatMessage({
      defaultMessage: "Connect an AI assistant",
      id: "xxhe/AR3rY",
      description: "Support page link to the MCP setup guide",
    }),
    toolReferenceLink: intl.formatMessage({
      defaultMessage: "See what a connected assistant can do",
      id: "LowIqXPajb",
      description: "Support page link to the MCP tool reference",
    }),
    statusLink: intl.formatMessage({
      defaultMessage: "Check service status",
      id: "j2FoYd+5+F",
      description: "Support page link to the status page",
    }),
    privacyLink: intl.formatMessage({
      defaultMessage: "Read the privacy policy",
      id: "NTKjB3Xna5",
      description: "Support page link to the privacy policy",
    }),
  };
}
