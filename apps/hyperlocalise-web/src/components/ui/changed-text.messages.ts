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

export const changedTextMessages = defineMessages({
  removed: {
    defaultMessage: "Removed:",
    id: "2tOY2eLqVj",
    description: "Screen-reader text before words that a change took out of a text",
  },
  added: {
    defaultMessage: "Added:",
    id: "lG4Y0ZbXTJ",
    description: "Screen-reader text before words that a change put into a text",
  },
});
