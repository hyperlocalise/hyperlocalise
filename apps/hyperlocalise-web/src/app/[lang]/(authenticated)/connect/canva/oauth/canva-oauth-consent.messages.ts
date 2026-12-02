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

export const canvaOauthConsentMessages = defineMessages({
  title: {
    defaultMessage: "Connect Canva to Hyperlocalise",
    id: "KQoOqOSNYf",
    description: "Title for the Canva OAuth consent page",
  },
  description: {
    defaultMessage:
      "Canva is requesting access to localize designs through a Hyperlocalise workspace.",
    id: "zkIb8aZFeD",
    description: "Description for the Canva OAuth consent page",
  },
  missingRequest: {
    defaultMessage:
      "This Canva authorization request is missing or expired. Start again from Canva.",
    id: "NyPxv6K9eG",
    description: "Error when the Canva OAuth request cookie is missing",
  },
  canvaLogoAlt: {
    defaultMessage: "Canva",
    id: "TAy0xKjrsK",
    description: "Alt text for the Canva mark on the OAuth consent page",
  },
  hyperlocaliseLogoAlt: {
    defaultMessage: "Hyperlocalise",
    id: "RFdKNL90NT",
    description: "Alt text for the Hyperlocalise mark on the Canva OAuth consent page",
  },
  autoCreateHint: {
    defaultMessage:
      "Allow creates or reuses the Canva connection (API key) in the selected workspace. If that workspace has no native projects, Hyperlocalise also creates a default native project bound to that connection.",
    id: "3JlfRFoiWe",
    description: "Hint on Canva OAuth consent under the workspace picker",
  },
  workspaceLabel: {
    defaultMessage: "Workspace",
    id: "8VbiWRUTmS",
    description: "Label for the workspace picker on the Canva OAuth consent page",
  },
  noWorkspaces: {
    defaultMessage:
      "You need permission to connect Canva in at least one workspace. Ask a workspace admin to grant you integration access.",
    id: "A261QBkgJO",
    description: "Shown when the user has no workspaces eligible for Canva OAuth consent",
  },
  allow: {
    defaultMessage: "Allow access",
    id: "FsR2aF2lzP",
    description: "Approve Canva OAuth access",
  },
  deny: {
    defaultMessage: "Deny",
    id: "qz4qD1ttxo",
    description: "Deny Canva OAuth access",
  },
});
