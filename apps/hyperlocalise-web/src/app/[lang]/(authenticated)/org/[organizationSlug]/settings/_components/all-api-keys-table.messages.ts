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

export const allApiKeysTableMessages = defineMessages({
  tableLabel: {
    defaultMessage: "API keys",
    id: "p/rYcm0nvc",
    description: "Accessible name of the list of API keys",
  },
  typeToken: {
    defaultMessage: "Personal access token",
    id: "fQ10eoFEhK",
    description: "Type of an API key that belongs to one person",
  },
  typeHyperlab: {
    defaultMessage: "Hyperlab key",
    id: "E3a7T9QWr4",
    description: "Type of an API key that apps use to read Hyperlab flags and experiments",
  },
  summary: {
    defaultMessage:
      "{total, plural, one {# key} other {# keys}} in this list. {active, number} active.",
    id: "oTeII25qk4",
    description: "Count below the table with every API key",
  },
  columnType: {
    defaultMessage: "Type",
    id: "NXS8kUifgY",
    description: "API keys table column for the kind of key",
  },
});
