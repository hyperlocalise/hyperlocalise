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

export const contentEditorSyncStatusMessages = defineMessages({
  saved: {
    defaultMessage: "Saved",
    id: "ESjROYqrke",
    description: "Read out by a screen reader when a save in the editor has reached the server",
  },
  notSaved: {
    defaultMessage: "{count, plural, one {# change not saved} other {# changes not saved}}",
    id: "R6pbkD1x6C",
    description: "Button in the editor header when the server refused saves or comments",
  },
  notSavedTitle: {
    defaultMessage: "Not saved",
    id: "MXXjXzEScw",
    description: "Heading over the edits the server refused, each with its text and the reason",
  },
  deleted: {
    defaultMessage: "This string was deleted while you were editing it.",
    id: "q1XOSH6SVW",
    description: "Reason in the header's list of unsaved text, for a string that no longer exists",
  },
  unsent: {
    defaultMessage:
      "Live editing was turned off before this was sent. Copy the text and save it again.",
    id: "08c98FkQ3v",
    description:
      "Reason in the header's list of unsaved text, for an edit kept in the browser that was never sent",
  },
  copy: {
    defaultMessage: "Copy text",
    id: "KrBNpJeVjN",
    description: "Button that copies the text of an edit the server refused",
  },
  dismiss: {
    defaultMessage: "Discard",
    id: "gU00/5RaSj",
    description: "Button that drops the text of an edit the server refused",
  },
});
