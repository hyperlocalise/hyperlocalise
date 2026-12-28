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

export const formDialogMessages = defineMessages({
  cancel: {
    defaultMessage: "Cancel",
    id: "w4TVtM8zMY",
    description: "Closes a dialog with a form, such as Create glossary, without saving",
  },
  fieldsToFix: {
    defaultMessage: "{count, plural, one {# field to fix} other {# fields to fix}}",
    id: "EM3Tm39Bk/",
    description: "Beside the button of a dialog, after it was pressed with empty or wrong fields",
  },
  discardTitle: {
    defaultMessage: "Discard your changes?",
    id: "5jhHDxf+qV",
    description: "Question when people close a dialog that they typed or chose something in",
  },
  discardDescription: {
    defaultMessage: "What you entered will be lost.",
    id: "dkdQU6uZbM",
    description: "Explains what happens when people close a dialog without sending it",
  },
  keepEditing: {
    defaultMessage: "Keep editing",
    id: "KLlmFxmJv2",
    description: "Button that goes back to the dialog with what people entered",
  },
  discard: {
    defaultMessage: "Discard",
    id: "oTBfJmfmtd",
    description: "Button that closes a dialog and loses what people entered",
  },
  stepDone: {
    defaultMessage: "Completed",
    id: "LaPyBZRvqR",
    description: "Said by screen readers after a step of a dialog that is done, such as Verify",
  },
});
