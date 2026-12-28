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

export const reconnectHintMessages = defineMessages({
  reconnectHint: {
    defaultMessage: "Reconnect {providerName} to keep this integration working.",
    id: "lXXmdSGuM3",
    description: "Hint when a WorkOS Pipes installation needs reauthorization",
  },
});
