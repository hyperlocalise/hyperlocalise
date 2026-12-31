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

export const groupedTableMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load this group.",
    id: "uPePezIiOR",
    description: "Error heading when a grouped workspace table section fails to load",
  },
  loadFailedFallback: {
    defaultMessage: "Try again.",
    id: "oh23JqGlqV",
    description: "Fallback error when a grouped workspace table section fails without a message",
  },
  retry: {
    defaultMessage: "Try again",
    id: "+LfdxWGRXO",
    description: "Button to retry loading a grouped workspace table section",
  },
});
