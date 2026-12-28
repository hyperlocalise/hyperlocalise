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

export const undoJobButtonMessages = defineMessages({
  undo: {
    defaultMessage: "{count, plural, one {Undo # translation} other {Undo # translations}}",
    id: "P00zooNS7L",
    description:
      "Button on a job's run. It puts back the translations the job wrote and nobody changed since",
  },
  undoAll: {
    defaultMessage: "Undo translations",
    id: "wZ7TkqOVdF",
    description:
      "Button on the run of a very large job. It opens a dialog that says the job can't be undone",
  },
  title: {
    defaultMessage: "Undo this job's translations?",
    id: "PsQxSek4Mz",
    description: "Title of the dialog that asks before undoing a job",
  },
  description: {
    defaultMessage:
      "{count, plural, one {# translation goes back to its text from before the job.} other {# translations go back to their text from before the job.}} Strings that had no translation are untranslated again.",
    id: "Eg81zRK5Y6",
    description:
      "Body of the dialog that asks before undoing a job. It says how many translations change",
  },
  changedSince: {
    defaultMessage:
      "{count, plural, one {# translation was changed after the job and stays as it is.} other {# translations were changed after the job and stay as they are.}}",
    id: "2M/8vAXFld",
    description: "Second line of the dialog that asks before undoing a job",
  },
  confirm: {
    defaultMessage: "Undo translations",
    id: "ApR2r2DYI4",
    description: "Confirm button of the dialog that asks before undoing a job",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "JkRwlADJjl",
    description: "Cancel button of the dialog that asks before undoing a job",
  },
  tooLargeTitle: {
    defaultMessage: "This job is too large to undo",
    id: "i74KElCWUr",
    description: "Title of the dialog on a job that wrote too many translations to undo",
  },
  tooLargeDescription: {
    defaultMessage:
      "It wrote more than {limit, number} translations, and only that many can go back at once. You can still go back in each string's history.",
    id: "VrlwbkFLvy",
    description: "Body of the dialog on a job that wrote too many translations to undo",
  },
  close: {
    defaultMessage: "Close",
    id: "eHCuoXSF/d",
    description: "Button that closes the dialog on a job that is too large to undo",
  },
});
