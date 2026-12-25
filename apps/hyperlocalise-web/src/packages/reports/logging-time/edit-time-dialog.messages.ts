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

export const editTimeDialogMessages = defineMessages({
  deleteTime: {
    id: "gmbZIhCfIu",
    defaultMessage: "Delete entry",
    description: "Button that deletes a time entry",
  },
  deleteTimeDescription: {
    defaultMessage: "The time and its note are removed from this task and from the reports.",
    id: "EGqa6oBIoz",
    description: "What happens when a time entry is deleted",
  },
  deleteTimeTitle: {
    defaultMessage: "Delete {time} on {date}?",
    id: "S8n5mTkdZ+",
    description:
      "Question before a time entry is deleted; time is such as 1h 30m, date is the day of the work",
  },
  editTimeDescription: {
    id: "CgZg6J6M/Y",
    defaultMessage: "Change the day, time or note, or delete the entry.",
    description: "Description of the dialog for changing a time entry",
  },
  editTimeTitle: {
    id: "t4eO7Nji1M",
    defaultMessage: "Edit time",
    description: "Title of the dialog for changing a time entry",
  },
  saveTime: {
    id: "i4rxR8ZBA6",
    defaultMessage: "Save",
    description: "Button that saves a changed time entry",
  },
  timeDeleteFailed: {
    defaultMessage: "Couldn't delete the time entry",
    id: "VGKzroP5bQ",
    description: "Title of the notice when a time entry could not be deleted",
  },
  timeSaveFailed: {
    defaultMessage: "Couldn't save the time entry",
    id: "yySi9OVrq5",
    description: "Title of the notice when a time entry could not be saved",
  },
});
