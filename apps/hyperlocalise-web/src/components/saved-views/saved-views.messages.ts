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

export const savedViewsMessages = defineMessages({
  deleted: {
    id: "tAVJFicMI+",
    defaultMessage: "Deleted “{name}”",
    description: "Notice after someone deletes a saved view of a list. It has an Undo button",
  },
  undo: {
    id: "I27cWKGeln",
    defaultMessage: "Undo",
    description: "Button in a notice that brings back the saved view that was just deleted",
  },
  updated: {
    id: "5yiLuSDwVP",
    defaultMessage: "Updated “{name}”",
    description: "Notice after someone saves the current filters in a view that exists already",
  },
  nameTaken: {
    id: "Qjfp3duSem",
    defaultMessage: "You already have a view with this name. Choose another name.",
    description: "Error when someone renames a saved view to a name another one has",
  },
  limitReached: {
    id: "E/ppvab7Dk",
    defaultMessage: "This list holds 50 saved views. Delete one to save another.",
    description: "Error when someone saves one more view of a list than it can hold",
  },
  saveFailed: {
    id: "eC1dsY9oLl",
    defaultMessage: "Couldn't save the view",
    description: "Error when saving, renaming or updating a saved view fails",
  },
  deleteFailed: {
    id: "k5OgYTZaqD",
    defaultMessage: "Couldn't delete the view",
    description: "Error when deleting a saved view fails",
  },
});
