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

export const researchLocalePickerMessages = defineMessages({
  localeLabel: {
    defaultMessage: "Research language",
    id: "iXzCpO1bKR",
    description: "Shared locale selector label",
  },
  editLocales: {
    defaultMessage: "Edit languages",
    id: "3LWxjz3bsY",
    description: "Manage domain locales from research",
  },
  moreLocales: {
    defaultMessage: "{count, plural, one {# more language} other {# more languages}}",
    id: "zVStsr4Q75",
    description: "Button that opens a menu with the languages that don't fit in the line",
  },
});
