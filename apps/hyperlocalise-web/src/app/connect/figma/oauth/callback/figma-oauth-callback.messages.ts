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

export const figmaOauthCallbackMessages = defineMessages({
  figmaLogoAlt: {
    defaultMessage: "Figma",
    id: "0IPdxAm3k4",
    description: "Alt text for the Figma mark on the Figma sign-in result page",
  },
  pendingTitle: {
    defaultMessage: "Finishing sign-in…",
    id: "ez1QUN6yO/",
    description: "Title while the Figma sign-in result is being saved",
  },
  pendingDescription: {
    defaultMessage: "This takes a moment. Keep this tab open.",
    id: "QyVKStUwP7",
    description: "Description while the Figma sign-in result is being saved",
  },
  connectedTitle: {
    defaultMessage: "Figma is connected",
    id: "7KgzrfY8a0",
    description: "Title after the Figma plugin was connected",
  },
  connectedDescription: {
    defaultMessage:
      "Go back to Figma. The Hyperlocalise plugin picks up the connection on its own. You can close this tab.",
    id: "UFM0L0oklb",
    description: "Description after the Figma plugin was connected",
  },
  deniedTitle: {
    defaultMessage: "Connection cancelled",
    id: "1wipgUWm3T",
    description: "Title when the user denied access to the Figma plugin",
  },
  deniedDescription: {
    defaultMessage:
      "Nothing was connected. To try again, choose Connect in the Hyperlocalise plugin in Figma.",
    id: "pjPu7P66eG",
    description: "Description when the user denied access to the Figma plugin",
  },
  failedTitle: {
    defaultMessage: "Couldn't connect Figma",
    id: "y3zZfPT109",
    description: "Title when the Figma plugin sign-in failed",
  },
  failedDescription: {
    defaultMessage:
      "Close this tab and choose Connect in the Hyperlocalise plugin in Figma to try again.",
    id: "Ug3vLD78Ly",
    description: "Description when the Figma plugin sign-in failed",
  },
  missingDescription: {
    defaultMessage:
      "This page was opened without a sign-in response. Choose Connect in the Hyperlocalise plugin in Figma to start again.",
    id: "y8MZ0BAji3",
    description: "Description when the Figma sign-in result page has no response to save",
  },
  errorDetail: {
    defaultMessage: "Details: {detail}",
    id: "IlTEesLVzp",
    description: "Technical detail shown under a failed Figma sign-in",
  },
  closeTab: {
    defaultMessage: "Close tab",
    id: "QAXECTgcA+",
    description: "Button that closes the Figma sign-in result tab",
  },
});
