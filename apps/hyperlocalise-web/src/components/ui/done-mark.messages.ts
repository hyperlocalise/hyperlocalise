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

/** What a `DoneMark` says. One or two words: the place it shows in says what it is about. */
export const doneMarkMessages = defineMessages({
  saved: {
    defaultMessage: "Saved",
    id: "68CHqtfLdd",
    description: "Shown for two seconds beside a control or row after a change was saved",
  },
  added: {
    defaultMessage: "Added",
    id: "kh+bsQqepn",
    description: "Shown for two seconds beside a control or row after an item was added to a list",
  },
  created: {
    defaultMessage: "Created",
    id: "Utqc7i30nh",
    description: "Shown for two seconds beside or in a control after it made something new",
  },
  removed: {
    defaultMessage: "Removed",
    id: "gCAz66fp+C",
    description:
      "Shown for two seconds beside a control or row after an item was removed from a list",
  },
  archived: {
    defaultMessage: "Archived",
    id: "/Mgvc/pCne",
    description:
      "Shown beside a row after an item was archived. An Undo button stands in the same row.",
  },
  restored: {
    defaultMessage: "Restored",
    id: "80mXa3CGQ8",
    description: "Shown for two seconds beside a row after an archived item was brought back",
  },
  undo: {
    defaultMessage: "Undo",
    id: "GrfbTeRfQN",
    description: "Button in a row that was just archived or removed, which brings the item back",
  },
  connected: {
    defaultMessage: "Connected",
    id: "KlhJgr/qLz",
    description: "Shown for two seconds beside a control or row after an integration was connected",
  },
  disconnected: {
    defaultMessage: "Disconnected",
    id: "5axPDrXw9N",
    description:
      "Shown for two seconds beside a control or row after an integration was disconnected",
  },
  reset: {
    defaultMessage: "Reset",
    id: "84FQ39UcfA",
    description:
      "Shown for two seconds beside a control after settings went back to their defaults. Past tense, not a command.",
  },
  updated: {
    defaultMessage: "Updated",
    id: "jlhJRfzOhf",
    description: "Shown for two seconds beside a control or row after a list was fetched again",
  },
  sent: {
    defaultMessage: "Sent",
    id: "+xmHAfQxMb",
    description: "Shown for two seconds on a button after something was sent to someone for review",
  },
  moved: {
    defaultMessage: "Moved",
    id: "664D+PY2cS",
    description: "Shown for two seconds on the row of a file after it was moved or renamed",
  },
  deleted: {
    defaultMessage: "Deleted",
    id: "tu4G4vg6QV",
    description: "Shown for two seconds on a row after its file was deleted, before the row goes",
  },
  downloaded: {
    defaultMessage: "Downloaded",
    id: "foO/islUk0",
    description: "Shown for two seconds on a download button after the download worked",
  },
});
