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

export const contentEditorKeyContextEditorMessages = defineMessages({
  addContext: {
    defaultMessage: "Add context",
    id: "1wp/kKBa8V",
    description:
      "Button in the context panel that opens the field for writing a note for translators about where and how the string is used",
  },
  editContext: {
    defaultMessage: "Edit context",
    id: "2aLLrv/0zz",
    description:
      "Button in the context panel that opens the field for changing the string's note for translators",
  },
  contextLabel: {
    defaultMessage: "Context for translators",
    id: "ep8cR3vqOG",
    description:
      "Label of the field where a manager writes a note for translators about where and how the string is used",
  },
  contextPlaceholder: {
    defaultMessage:
      "Where this string appears and how it is used, for example: Button on the checkout page.",
    id: "1t8KfsDt3x",
    description: "Placeholder of the field for a string's note for translators",
  },
  contextCount: {
    defaultMessage: "{count, number} / {max, number}",
    id: "n076/5VudE",
    description:
      "Character count under the field for a string's note for translators, against its limit",
  },
  contextTooLong: {
    defaultMessage: "Keep the context to {max, number} characters or fewer.",
    id: "bxftrLPUdK",
    description: "Error when a string's note for translators is longer than the limit",
  },
  contextHint: {
    defaultMessage: "Ctrl or ⌘ + Enter to save, Esc to cancel.",
    id: "G0j5TmDij4",
    description: "Keyboard hint under the field for the string's note for translators",
  },
  save: {
    defaultMessage: "Save",
    id: "q9ECUzDCKx",
    description: "Button that saves the string's note for translators",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "4FIF0GxuD8",
    description:
      "Button that closes the field for the string's note for translators without saving",
  },
  removeContext: {
    defaultMessage: "Remove context",
    id: "0E4+363Ezk",
    description: "Button that clears the string's note for translators",
  },
  contextFailed: {
    defaultMessage: "The context could not be saved.",
    id: "JY1lg+kDBa",
    description: "Error when saving a string's note for translators fails",
  },
});
