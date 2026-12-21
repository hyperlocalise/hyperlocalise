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

export const jobComesAfterFieldMessages = defineMessages({
  label: {
    defaultMessage: "Comes after",
    id: "WDLvPq44w7",
    description:
      "Label of the row on a task's page naming the earlier task that must be finished before this one can start",
  },
  earlierTask: {
    defaultMessage: "Earlier task",
    id: "N9QT573W/v",
    description:
      "Link text on a task's page for the task it comes after, shown when that task's title cannot be read",
  },
  waiting: {
    defaultMessage: "This task opens when that one is marked done.",
    id: "ENcX8x40/s",
    description: "Note on a waiting task's page, under the link to the earlier task it comes after",
  },
  none: {
    defaultMessage: "None",
    id: "bm9u/IDJ7F",
    description:
      "Value of the Comes after row on a task's page when the task does not wait for another task",
  },
  change: {
    defaultMessage: "Change",
    id: "ZyUEWbVDMm",
    description:
      "Button next to the Comes after row on a task's page that opens a list of tasks to pick the earlier task from",
  },
  set: {
    defaultMessage: "Set",
    id: "kV/9KA+9NK",
    description:
      "Button in the Comes after row on a task's page, when the task waits for no other task, that opens a list of tasks to pick one from",
  },
  pickerAria: {
    defaultMessage: "Choose the task this one comes after",
    id: "E6O8ECI+aV",
    description:
      "Accessible name of the button on a task's page that opens the list of tasks this task can come after",
  },
  searchPlaceholder: {
    defaultMessage: "Search tasks…",
    id: "5Y33kpcIv3",
    description: "Placeholder of the search field in the list of tasks a task can come after",
  },
  loading: {
    defaultMessage: "Loading tasks…",
    id: "+dPqYMj0IK",
    description: "Shown in the list of tasks a task can come after while it loads",
  },
  empty: {
    defaultMessage: "No open tasks in this project",
    id: "M0Bj6qhigI",
    description:
      "Shown in the list of tasks a task can come after when the project has no other open task it can wait for",
  },
  noneOption: {
    defaultMessage: "Does not come after another task",
    id: "EG7PCqGq0W",
    description:
      "Option at the top of the list of tasks a task can come after, which clears it so the task opens now",
  },
  tasksGroup: {
    defaultMessage: "Open tasks in this project",
    id: "BifGzaPdX7",
    description: "Heading of the list of tasks a task can come after",
  },
  saveSuccess: {
    defaultMessage: "Updated what this task comes after",
    id: "6xMs3kfcje",
    description: "Toast after a manager changed or cleared the task a task comes after",
  },
  saveFailed: {
    defaultMessage: "Could not change what this task comes after",
    id: "HYZ1CjNrC6",
    description: "Toast when changing the task a task comes after failed for an unexpected reason",
  },
  cycleError: {
    defaultMessage: "That task already comes after this one. Pick another task.",
    id: "il/Mvb7l26",
    description:
      "Toast when a manager picks, as the earlier task, a task that itself waits for this task",
  },
  notOpenError: {
    defaultMessage: "That task is failed or cancelled, so this task would never open.",
    id: "LWx+d9QyfW",
    description: "Toast when a manager picks a failed or cancelled task as the earlier task",
  },
  unsupportedError: {
    defaultMessage: "Only a proofread or edit task can wait for another task.",
    id: "4HsXUMx9Nc",
    description: "Toast when a task cannot be made to wait for another task",
  },
});
