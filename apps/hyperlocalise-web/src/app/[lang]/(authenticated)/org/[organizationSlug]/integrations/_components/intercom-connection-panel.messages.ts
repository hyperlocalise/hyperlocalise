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

export const intercomConnectionPanelMessages = defineMessages({
  helpCentersFailed: {
    id: "dtNdxs1zIz",
    defaultMessage: "Failed to load the Help Centers from Intercom.",
    description: "Error on the connected Intercom panel in place of the list of Help Centers",
  },
  loadErrorDescription: {
    defaultMessage: "Unable to load the Intercom connection right now.",
    id: "odqLHGre3m",
    description: "Intercom integration row description when connection status fails to load",
  },
  connectedStatus: {
    defaultMessage: "Connected",
    id: "SALsrEbsZU",
    description: "Status title shown in the Intercom manage panel when connected",
  },
  connectedDescription: {
    defaultMessage:
      "Import Help Center articles into a native project, then push approved translations back as Intercom drafts.",
    id: "kSpMqJFNPn",
    description: "Explanation of what a connected Intercom workspace can do",
  },
  tokenSuffix: {
    defaultMessage: "Token ending in {suffix}",
    id: "Wh+pyeiIA0",
    description: "Secondary Intercom connection detail showing the stored token suffix",
  },
  regionLabel: {
    defaultMessage: "Region · {region}",
    id: "vQARQEeGSN",
    description: "Intercom REST region shown in the connected manage panel",
  },
  helpCentersLabel: {
    defaultMessage: "Help Centers",
    id: "YXFxRGJgKh",
    description: "Heading above Help Centers on the connected Intercom panel",
  },
  noHelpCenters: {
    defaultMessage: "No Help Centers were found on this workspace.",
    id: "W/3qaSxy0d",
    description: "Empty state when a connected Intercom workspace has no Help Centers",
  },
  openAutomations: {
    defaultMessage: "Open automations",
    id: "i2gq9AbUIT",
    description: "Link from the Intercom connection panel to workspace automations",
  },
  disconnect: {
    defaultMessage: "Disconnect",
    id: "vAl33la+cf",
    description: "Button label to disconnect Intercom",
  },
  disconnecting: {
    defaultMessage: "Disconnecting…",
    id: "AW2iTpnW/h",
    description: "Disconnect button label while Intercom is being disconnected",
  },
  authorizeUrlFailedToast: {
    defaultMessage: "Failed to start the Intercom connection.",
    id: "POgqFuVLk+",
    description: "Toast when the Intercom WorkOS authorize URL cannot be created",
  },
  disconnectedToast: {
    defaultMessage: "Intercom disconnected.",
    id: "X4e5FCrkXH",
    description: "Toast after Intercom is disconnected",
  },
  disconnectFailed: {
    defaultMessage: "Failed to disconnect Intercom.",
    id: "LewgKQxaFX",
    description: "Toast when Intercom disconnect fails",
  },
});
