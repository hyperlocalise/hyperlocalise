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
  unsynced: {
    defaultMessage: "{count, plural, one {# unsynced change} other {# unsynced changes}}",
    id: "F7KMXUWl3s",
    description:
      "Button in the editor header while saves and comments wait for the server's confirmation",
  },
  offline: {
    defaultMessage: "Offline",
    id: "PYWV6rktu4",
    description: "Button in the editor header while the server cannot be reached",
  },
  offlineUnsynced: {
    defaultMessage: "Offline, {count, plural, one {# unsynced change} other {# unsynced changes}}",
    id: "hJdTUpEZaE",
    description:
      "Button in the editor header while the server cannot be reached and saves or comments wait for it",
  },
  notSaved: {
    defaultMessage: "{count, plural, one {# change not saved} other {# changes not saved}}",
    id: "R6pbkD1x6C",
    description: "Button in the editor header when the server refused saves or comments",
  },
  unsyncedDetail: {
    defaultMessage: "Your changes are kept in this browser while they are sent.",
    id: "7uNVjIg1EN",
    description: "Explains the unsynced changes button in the editor header",
  },
  offlineDetail: {
    defaultMessage:
      "You can keep working. Your changes are kept in this browser and sent when the connection is back.",
    id: "+XbMdBTHSL",
    description: "Explains what happens to edits while the server cannot be reached",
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
  copied: {
    defaultMessage: "Text copied",
    id: "tnwBRVjoGY",
    description: "Confirmation after copying the text of an edit the server refused",
  },
  copyFailed: {
    defaultMessage: "Couldn't copy the text. Select it and copy it yourself.",
    id: "jOfVDSamjL",
    description: "Error when the browser does not allow copying",
  },
  dismiss: {
    defaultMessage: "Discard",
    id: "gU00/5RaSj",
    description: "Button that drops the text of an edit the server refused",
  },
});
