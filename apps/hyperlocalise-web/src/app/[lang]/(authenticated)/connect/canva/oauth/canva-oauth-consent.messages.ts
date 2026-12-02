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
      "Canva is requesting access to localize designs through a Hyperlocalise workspace connection.",
    id: "Cil9vaybzd",
    description: "Description for the Canva OAuth consent page",
  },
  missingRequest: {
    defaultMessage:
      "This Canva authorization request is missing or expired. Start again from Canva.",
    id: "NyPxv6K9eG",
    description: "Error when the Canva OAuth request cookie is missing",
  },
  openingPopup: {
    defaultMessage: "Opening authorization…",
    id: "brJfTJEd7f",
    description: "Loading state while the Canva OAuth consent popup opens",
  },
  popupHostTitle: {
    defaultMessage: "Continue in the popup",
    id: "F8u5YTSukL",
    description: "Title when Canva OAuth consent opened in a centered popup window",
  },
  popupHostDescription: {
    defaultMessage:
      "Hyperlocalise opened a centered window for you to review access. Complete sign-in and consent there, then return to Canva.",
    id: "8Ozd8hZ3KJ",
    description: "Instructions when Canva OAuth runs in a popup window",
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
      "Hyperlocalise will create a Canva connection in your active workspace when you allow access.",
    id: "MqZZ4+OoqJ",
    description: "Hint on Canva OAuth consent when no existing connection is selected",
  },
  connectionLabel: {
    defaultMessage: "Workspace connection",
    id: "T8LFTkce6e",
    description: "Label for the Canva connection picker on the OAuth consent page",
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
