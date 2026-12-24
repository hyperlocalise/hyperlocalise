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

export const contentEditorSegmentSendBackMessages = defineMessages({
  sendBackAction: {
    defaultMessage: "Send back to translator…",
    id: "fNnScPmW6g",
    description:
      "String menu item for a reviewer: opens a dialog to send a translated string back to the person who translated it",
  },
  dialogTitle: {
    defaultMessage: "Send back to translator",
    id: "1/tXytZm0Y",
    description: "Title of the dialog where a reviewer sends a translated string back",
  },
  dialogDescription: {
    defaultMessage:
      "The translation is marked rejected and keeps its text. Your reason is posted as a comment on the string, and the person who translated it is notified.",
    id: "jpm+DVy5CQ",
    description: "Explains what sending a string back does, in the send back dialog",
  },
  reasonLabel: {
    defaultMessage: "Reason",
    id: "zGoKAAQdy0",
    description: "Label of the field where the reviewer says why the string is sent back",
  },
  reasonPlaceholder: {
    defaultMessage: "What should the translator change?",
    id: "uUUX5R6cCl",
    description: "Placeholder in the send back reason field",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "zg6girBUQ+",
    description: "Closes the send back dialog without sending the string back",
  },
  confirm: {
    defaultMessage: "Send back",
    id: "fl0cBo5bMP",
    description: "Button in the send back dialog that sends the string back to its translator",
  },
  sentBack: {
    defaultMessage: "Sent back to the translator",
    id: "s1zFez2rEp",
    description: "Toast after a reviewer sent a string back and its translator was notified",
  },
  sentBackTaskReopened: {
    defaultMessage: "Sent back to the translator, and their task is open again",
    id: "ZQiyBU6HqH",
    description:
      "Toast after a reviewer sent a string back: its translator was notified and the task of theirs that held the string, already marked done, was reopened so they can fix it",
  },
  sentBackNobodyNotified: {
    defaultMessage: "Sent back. Nobody else translated this string, so nobody was notified.",
    id: "FhnjdF2UQQ",
    description:
      "Toast after a reviewer sent a string back but no other person had translated it, so no notification went out",
  },
  changedSinceLoaded: {
    defaultMessage:
      "Someone changed this translation after you opened it. Check the new text, then send it back again if it still needs work.",
    id: "o8e4yWksmt",
    description:
      "Error when a send back is refused because another person changed the translation since the editor loaded it; the editor then shows their text",
  },
  failedToSendBack: {
    defaultMessage: "Could not send the string back",
    id: "Aul0VeyI8H",
    description: "Error shown when sending a string back to its translator fails",
  },
});
