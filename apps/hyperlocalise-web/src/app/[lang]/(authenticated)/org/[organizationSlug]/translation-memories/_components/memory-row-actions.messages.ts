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

export const memoryRowActionsMessages = defineMessages({
  trigger: {
    defaultMessage: "Actions for {memoryName}",
    id: "d40VETtlW5",
    description:
      "Accessible label of the button that opens the actions of a translation memory in the library",
  },
  open: {
    defaultMessage: "Open",
    id: "/owII4/l/0",
    description: "Menu item that opens a translation memory",
  },
  openInProvider: {
    defaultMessage: "Open in provider",
    id: "tKvr632+tI",
    description: "Menu item that opens a translation memory in the external system it comes from",
  },
  rename: {
    defaultMessage: "Rename",
    id: "PDZ1QzSEaE",
    description: "Menu item that edits the name and description of a translation memory",
  },
  export: {
    defaultMessage: "Export",
    id: "7Bf6uQH7qz",
    description: "Menu item that exports a translation memory",
  },
  importHistory: {
    defaultMessage: "Import history",
    id: "GHJzJjmvDK",
    description: "Menu item that opens the past imports and exports of a translation memory",
  },
  delete: {
    defaultMessage: "Delete memory",
    id: "ChQpbSVpIW",
    description: "Menu item that deletes a translation memory",
  },
});
