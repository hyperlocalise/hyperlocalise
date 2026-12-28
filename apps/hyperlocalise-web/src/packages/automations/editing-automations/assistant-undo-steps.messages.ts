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

export const assistantUndoStepsMessages = defineMessages({
  undoTitle: {
    defaultMessage: "Undo the assistant's changes?",
    id: "jgb7zlDoDb",
    description: "Title of the dialog shown before undoing a turn of the assistant",
  },
  undoDescription: {
    defaultMessage:
      "This takes back everything the assistant changed in that turn, including anything you edited since. Redo brings it back.",
    id: "7YJ3F1AQei",
    description: "Body of the dialog shown before undoing a turn of the assistant",
  },
  undoConfirm: {
    defaultMessage: "Undo",
    id: "qS4rFZJx4J",
    description: "Confirm button of the dialog shown before undoing a turn of the assistant",
  },
  undoCancel: {
    defaultMessage: "Keep",
    id: "KQXF59dqej",
    description: "Cancel button of the dialog shown before undoing a turn of the assistant",
  },
});
