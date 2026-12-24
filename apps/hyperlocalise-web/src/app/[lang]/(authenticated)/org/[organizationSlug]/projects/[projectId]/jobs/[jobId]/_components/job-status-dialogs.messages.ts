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

export const jobStatusDialogsMessages = defineMessages({
  becomes: {
    defaultMessage: "becomes",
    id: "/IuM3qzJUa",
    description:
      "Read out between the status a job has now and the one it gets, such as In progress becomes Done",
  },
  staysOpen: {
    defaultMessage: "The task stays open for now.",
    id: "LNwxXU/KBH",
    description:
      "Body of the dialog for marking a task done, when some strings are not translated and the reader may not finish it anyway",
  },
  cancelAll: {
    defaultMessage: "Cancel all",
    id: "+2L43/rjR6",
    description: "Button that cancels a job and every unfinished task that comes after it",
  },
  cancelLater: {
    defaultMessage:
      "{count, plural, one {Also cancel the # task that comes after it} other {Also cancel the # tasks that come after it}}",
    id: "J6xxTKmZ2L",
    description: "Checkbox in the dialog that cancels a job which other tasks wait for",
  },
  laterWait: {
    defaultMessage:
      "{count, plural, one {It keeps waiting and doesn't open.} other {They keep waiting and don't open.}}",
    id: "4pFTt/KYxd",
    description:
      "Under the checkbox for the tasks after a job, while it is not ticked: what happens to them",
  },
  laterCancelled: {
    defaultMessage:
      "{count, plural, one {Leave this unticked if it is still needed.} other {Leave this unticked if they are still needed.}}",
    id: "AU8/dlv4lx",
    description:
      "Under the checkbox for the tasks after a job, while it is ticked: when to leave them",
  },
});
