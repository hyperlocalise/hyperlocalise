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

export const connectionStateMessages = defineMessages({
  connected: {
    defaultMessage: "Connected",
    id: "2tAJXDm2rU",
    description: "Status of an integration that is connected and works",
  },
  checking: {
    defaultMessage: "Checking",
    id: "0syBSAA4KG",
    description: "Status of an integration while we test whether its saved key still works",
  },
  signInExpired: {
    defaultMessage: "Sign-in expired",
    id: "ALGcENxYlU",
    description: "Status of an integration that stopped working until someone signs in to it again",
  },
  keyRefused: {
    defaultMessage: "Key refused",
    id: "F35llnyIs/",
    description: "Status of an integration whose service no longer accepts the saved key or token",
  },
  couldNotConnect: {
    defaultMessage: "Couldn't connect",
    id: "008f0xcCQB",
    description: "Status of an integration that failed its last test for a reason we can't name",
  },
  off: {
    defaultMessage: "Turned off",
    id: "H8nNT+hkyH",
    description: "Status of an integration that is connected, but that someone switched off",
  },
});
