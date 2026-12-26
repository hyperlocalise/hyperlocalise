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

export const issueLocalePickerMessages = defineMessages({
  placeholder: {
    defaultMessage: "Select language",
    id: "3sIipfwJWr",
    description: "Placeholder for the issue locale picker",
  },
  anyLocale: {
    defaultMessage: "Any language",
    id: "mRtpHnrhb8",
    description: "Option to clear the issue locale filter",
  },
  clearLocale: {
    defaultMessage: "No language",
    id: "sA9vhCdykI",
    description: "Option to clear the issue locale value",
  },
  emptyProjectLocales: {
    defaultMessage: "No project languages configured",
    id: "MKRKPgzwET",
    description: "Shown when a project has no target locales for the picker",
  },
});
