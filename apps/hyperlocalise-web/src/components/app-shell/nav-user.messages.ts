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

export const navUserMessages = defineMessages({
  openAccountMenu: {
    defaultMessage: "Open account menu for {name}",
    id: "zMY6O3OGwK",
    description: "Screen-reader label for the account menu trigger button",
  },
  accountTooltip: {
    defaultMessage: "Account",
    id: "MIC7tMfqgJ",
    description: "Tooltip for the account menu button in the app shell header",
  },
  account: {
    defaultMessage: "Account",
    id: "8qa1pUW6eX",
    description: "Account settings link in the user menu",
  },
  members: {
    defaultMessage: "Members",
    id: "tUtjQfuwWO",
    description: "Workspace members link in the user menu",
  },
  apiKeys: {
    defaultMessage: "API keys",
    id: "iy6eNjNsls",
    description: "API keys settings link in the user menu",
  },
  billing: {
    defaultMessage: "Billing",
    id: "36gU2d3aFl",
    description: "Billing settings link in the user menu",
  },
  logOut: {
    defaultMessage: "Sign out",
    id: "kZ/cB6aIT7",
    description: "Sign-out action in the user account menu",
  },
});
