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

export const commentingMessages = defineMessages({
  cancel: {
    defaultMessage: "Cancel",
    id: "VU5MMSmW57",
    description: "Button that closes a box to write or change a comment, and drops the text",
  },
  save: {
    defaultMessage: "Save",
    id: "H2Exbb1ERH",
    description: "Button that saves the new text of a comment its author is changing",
  },
  editPlaceholder: {
    defaultMessage: "Edit comment…",
    id: "QVWxL+xKMe",
    description: "Placeholder in the box where people change a comment they wrote",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the comment",
    id: "Y6Da3EiZrh",
    description: "Shown under the box when a changed comment could not be saved",
  },
});
