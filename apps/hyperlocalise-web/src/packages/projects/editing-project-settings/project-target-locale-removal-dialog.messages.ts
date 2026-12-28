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

export const projectTargetLocaleRemovalDialogMessages = defineMessages({
  title: {
    defaultMessage:
      "{count, plural, one {Remove # target language?} other {Remove # target languages?}}",
    id: "cBFY3V4Zl3",
    description:
      "Title of the confirmation shown before saving project locales that remove targets",
  },
  description: {
    defaultMessage:
      "{locales} will no longer be translated, and their progress will stop appearing in this project. Existing translations are kept and come back if you add the language again.",
    id: "8DpHtJCofc",
    description:
      "Warning in the confirmation shown before saving project locales that remove target locales",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "1GEHkVD2YM",
    description: "Button that closes the target locale removal confirmation without saving",
  },
  confirm: {
    defaultMessage: "Remove and save",
    id: "wedceIXXU+",
    description: "Button that confirms removing target locales and saves the project locales",
  },
});
