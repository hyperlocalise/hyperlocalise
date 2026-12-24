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

export const projectDueDateMessages = defineMessages({
  label: {
    defaultMessage: "Project due date",
    id: "RNxH+HewAr",
    description: "Accessible label of the date a whole project is due",
  },
  set: {
    defaultMessage: "Set due date",
    id: "Avxj7CoewI",
    description: "Button that picks the date a whole project is due, when it has none",
  },
  due: {
    defaultMessage: "Due {date}",
    id: "WlvSyuZOpP",
    description: "When a whole project is due, such as 'Due Jan 14, 2027'",
  },
  overdue: {
    defaultMessage: "Overdue since {date}",
    id: "umXPWEuM0Y",
    description: "A project whose due date has passed while it still has open jobs",
  },
  saved: {
    defaultMessage:
      "{count, plural, =0 {Project due date saved.} one {Project due date saved. # open job moved with it.} other {Project due date saved. # open jobs moved with it.}}",
    id: "EXbcxgYY4p",
    description:
      "Toast after a project's due date changes. Open jobs that were due on the old date get the new one.",
  },
  removed: {
    defaultMessage: "Project due date removed.",
    id: "b4HhWr6DGF",
    description: "Toast after a project's due date is cleared",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the project's due date.",
    id: "XRBIz5PreU",
    description: "Error toast when a project's due date did not save",
  },
});
