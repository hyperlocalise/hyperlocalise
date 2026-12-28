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

export const contentEditorFailuresMessages = defineMessages({
  showString: {
    defaultMessage: "Show string",
    id: "gs649PvLH7",
    description:
      "Button above the string list, on a failure about one string. It opens that string in the list",
  },
  explain: {
    defaultMessage: "Couldn't explain this check",
    id: "WNFghWgzZm",
    description:
      "Content editor: under a string, when the AI explanation of a guideline check on it fails",
  },
});

export const saveFailureMessages = defineMessages({
  saveTranslationFailed: {
    defaultMessage: "Couldn't save the translation.",
    id: "V50ircXRip",
    description: "Fallback error when approving or saving a CAT translation fails",
  },
});
