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

export const tmsUserConnectButtonMessages = defineMessages({
  connect: {
    defaultMessage: "Connect {provider}",
    id: "Aa0lbVkG8M",
    description: "Button label to start connecting a TMS user account",
  },
  connecting: {
    defaultMessage: "Connecting...",
    id: "P+9nP38ODj",
    description: "Pending label while a TMS OAuth connection is starting",
  },
  startFailed: {
    defaultMessage: "Couldn't start the {provider} connection",
    id: "ArChOlYYTZ",
    description: "Toast error when starting a TMS OAuth connection fails",
  },
  windowBlocked: {
    defaultMessage: "Your browser blocked the sign-in window. Allow pop-ups and try again.",
    id: "tdd0TlTJ+L",
    description: "Reason shown when the browser did not open the window to sign in to a TMS",
  },
  connected: {
    defaultMessage: "{provider} connected",
    id: "PKfU/Ob4p7",
    description: "Toast after a person saved their own key for a TMS",
  },
});
