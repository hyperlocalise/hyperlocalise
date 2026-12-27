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

export const jobManagerNoteMessages = defineMessages({
  heading: {
    defaultMessage: "Note for managers",
    id: "qmE0aBGlkL",
    description: "Heading of a note on a job that only managers see, and the label of its text box",
  },
  readers: {
    defaultMessage: "Only managers see this",
    id: "Mu2VRvlZ/E",
    description: "Beside the heading of a job's note for managers: who can read it",
  },
  add: {
    defaultMessage: "Add a note for managers",
    id: "rOU1Qq6k9E",
    description: "Button on a job without a note for managers",
  },
  edit: {
    defaultMessage: "Edit note",
    id: "D8kBzLLIxx",
    description: "Button that opens a job's note for managers for editing",
  },
  placeholder: {
    defaultMessage: "Budget, the real deadline, what to watch for",
    id: "JI3l9R+HBR",
    description: "Examples in the empty text box of a job's note for managers",
  },
  save: {
    defaultMessage: "Save note",
    id: "BleJoZnDTf",
    description: "Button that saves a job's note for managers",
  },
  replace: {
    defaultMessage: "Replace with mine",
    id: "g/tRGYAgMq",
    description:
      "Button that saves a job's note for managers over what another manager wrote meanwhile",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "ww5vnvNTSI",
    description: "Button label while a job's note for managers is being saved",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "eC7JadouMG",
    description: "Button that stops editing a job's note for managers",
  },
  writer: {
    defaultMessage: "{name}, {when}",
    id: "1QVtSaxTS/",
    description:
      'Who last changed a job\'s note for managers and when, for example "Mia Tran, 5 hours ago"',
  },
  tooLong: {
    defaultMessage: "Shorten the note to {max, number} characters to save it",
    id: "JVfCI2KOF+",
    description: "Error under a job's note for managers that is over the limit",
  },
  changed: {
    defaultMessage: "{name} changed this note while you were writing",
    id: "n8vSRgLivO",
    description:
      "Shown while editing a job's note for managers when another manager saved a new text. Their text follows",
  },
  changedBySomeone: {
    defaultMessage: "Someone changed this note while you were writing",
    id: "Ek3wJyKc6C",
    description:
      "Shown while editing a job's note for managers when another manager, who has left since, saved a new text. Their text follows",
  },
  removedMeanwhile: {
    defaultMessage: "Another manager removed this note while you were writing",
    id: "cps8rt+mHM",
    description: "Shown while editing a job's note for managers when another manager removed it",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the note",
    id: "m6VJsnxWBA",
    description: "Title of the error when saving a job's note for managers fails",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the note for managers",
    id: "k8NraK37Rm",
    description: "Title of the error when a job's note for managers doesn't load",
  },
});
