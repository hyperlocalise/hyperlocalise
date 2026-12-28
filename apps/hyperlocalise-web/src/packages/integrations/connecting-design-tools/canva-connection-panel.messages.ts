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
"use client";

import { defineMessages } from "react-intl";

export const canvaConnectionPanelMessages = defineMessages({
  rowName: {
    defaultMessage: "Canva",
    id: "sOWOEfN8q6",
    description: "Name shown for the Canva integrations row",
  },
  rowDescription: {
    defaultMessage:
      "Create a workspace connection here. Designers then sign in from Canva with OAuth.",
    id: "EzTk/D/sRx",
    description: "Description for the Canva integrations row",
  },
  addConnection: {
    defaultMessage: "Add connection",
    id: "liYuh2p3oY",
    description: "Button to add a new Canva connection",
  },
  displayNameLabel: {
    defaultMessage: "Display name",
    id: "R/LlfIB0DY",
    description: "Label for Canva display name field",
  },
  apiKeyLabel: {
    defaultMessage: "API key",
    id: "483Q4BX8oa",
    description: "Label for the API key used by a Canva connection",
  },
  apiKeyHelp: {
    defaultMessage: "Choose a workspace API key with files and jobs read/write access.",
    id: "IqfvPpBfRa",
    description: "Help text for the Canva API key picker",
  },
  apiKeyPlaceholder: {
    defaultMessage: "Select an API key",
    id: "V8Lhw4iJS1",
    description: "Placeholder for the Canva API key picker",
  },
  save: {
    defaultMessage: "Save",
    id: "bf/8sd/M64",
    description: "Save Canva connection button",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "6A1bUgl3t/",
    description: "Cancel adding Canva connection",
  },
  regenerate: {
    defaultMessage: "Regenerate token",
    id: "8y3Le4FJl2",
    description: "Regenerate Canva connection token button",
  },
  fetchFailed: {
    defaultMessage: "Couldn't load Canva connections.",
    id: "eSpM4gKO8L",
    description: "Error when Canva connections cannot be loaded",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the Canva connection.",
    id: "C84UaUwgzf",
    description: "Error when Canva connection save fails",
  },
  regenerateFailed: {
    defaultMessage: "Couldn't regenerate the Canva connection token.",
    id: "pKjk2WqDSM",
    description: "Error when Canva token regeneration fails",
  },
  tokenDialogTitle: {
    defaultMessage: "Canva connection token created",
    id: "UC1o6K6WS+",
    description: "Title of the dialog that shows a new Canva connection token for the only time",
  },
  tokenDialogDescription: {
    defaultMessage:
      "For local development only. Paste it into a Canva app that runs on your computer. In production, people use Connect Hyperlocalise (OAuth).",
    id: "1EUKeriJIm",
    description: "What a new Canva connection token is for, in the dialog that shows it once",
  },
  tokenLost: {
    defaultMessage: "You can't see it again. If you lose it, regenerate the token.",
    id: "CBjF55feHx",
    description:
      "Text of the question when people close the dialog with a new Canva connection token that they have not copied",
  },
  tokenFieldName: {
    defaultMessage: "Canva connection token",
    id: "Qb3KJzl0e/",
    description: "Name for screen readers of the read-only field that shows a new Canva token once",
  },
  copyToken: {
    defaultMessage: "Copy token",
    id: "rrMT/tukOI",
    description: "Copy Canva connection token button",
  },
  tokenPrefix: {
    defaultMessage: "Token starting with {prefix}",
    id: "uyA3TF6irL",
    description: "Hint showing the stored Canva connection token prefix",
  },
  brandBound: {
    defaultMessage: "Linked to Canva brand {brandId}",
    id: "Xwo9y3RloU",
    description: "Shows the Canva brand bound to a connection",
  },
  enabled: {
    defaultMessage: "Turned on",
    id: "EKnaHgOpm2",
    description: "Badge shown when a Canva connection is enabled",
  },
  displayNameRequired: {
    defaultMessage: "Enter a display name.",
    id: "yD9TkWr+aV",
    description: "Validation error when Canva display name is missing",
  },
  apiKeyRequired: {
    defaultMessage: "Choose an API key.",
    id: "C0s0NtIxgf",
    description: "Validation error when Canva API key is missing",
  },
  noEligibleApiKeys: {
    defaultMessage: "Create an API key with files and jobs permissions first.",
    id: "1c/OEBKiks",
    description: "Empty state when no eligible API keys exist for Canva",
  },
  authorize: {
    defaultMessage: "Authorize Canva",
    id: "XHcfGv6Nhg",
    description: "Authorize the pending Canva app claim",
  },
  authorizeFailed: {
    defaultMessage: "Couldn't authorize the Canva app.",
    id: "c/Y5OdpgQC",
    description: "Error when Canva claim authorization fails",
  },
  authorizeSucceeded: {
    defaultMessage: "Canva app authorized. Return to Canva to finish connecting.",
    id: "+1cs/svT0T",
    description: "Stays in the Canva panel after a Canva claim is authorized",
  },
  claimPageTitle: {
    defaultMessage: "Connect Canva",
    id: "S+glJURN8d",
    description: "Title for the Canva claim authorization page",
  },
  claimPageDescription: {
    defaultMessage: "Choose a connection to authorize this Canva app install.",
    id: "/FnHAPAn3P",
    description: "Description for the Canva claim authorization page",
  },
  claimMissing: {
    defaultMessage: "This Canva connect request is missing or expired.",
    id: "D1ORmqTKWQ",
    description: "Error when a Canva claim id is missing",
  },
  disconnectBody: {
    defaultMessage:
      "Designers who signed in from Canva with it are signed out. Files and jobs that are already here stay.",
    id: "cyIDo3ONDb",
    description: "What happens after a Canva connection is removed, in the question before it",
  },
  disconnectWarning: {
    defaultMessage:
      "To connect again, create a new connection. Designers then need to sign in again.",
    id: "Un3qwoDhEv",
    description: "What people need to connect Canva again, in the question before it is removed",
  },
});
