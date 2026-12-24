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

export const googleDriveConnectionPanelMessages = defineMessages({
  authorizeUrlFailedToast: {
    id: "wqSTjFWqVr",
    defaultMessage: "Couldn't start Google Drive authorization.",
    description: "Toast when Google Drive OAuth URL request fails",
  },
  popupBlockedToast: {
    id: "3u8x1hrri6",
    defaultMessage: "Allow pop-ups to connect Google Drive.",
    description: "Toast when the Google Drive OAuth window is blocked",
  },
  disconnectFailed: {
    id: "C48k48/OF+",
    defaultMessage: "Couldn't disconnect Google Drive.",
    description: "Toast when Google Drive disconnect fails",
  },
  disconnectedToast: {
    id: "fyJXZt85Ww",
    defaultMessage: "Google Drive disconnected.",
    description: "Toast after Google Drive disconnect succeeds",
  },
  loadErrorDescription: {
    id: "SWpEPuuQ0N",
    defaultMessage: "Couldn't load Google Drive connection status.",
    description: "Integration row description when status fetch fails",
  },
  disconnect: {
    defaultMessage: "Disconnect",
    id: "aOeW19Oizh",
    description: "Button that removes the Google Drive connection",
  },
});
