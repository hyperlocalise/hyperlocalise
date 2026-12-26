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

export const contentEditorLockedStringMessages = defineMessages({
  locked: {
    defaultMessage: "Locked",
    id: "jZwDGjK7RL",
    description: "Badge shown when a CAT segment is locked against edits",
  },
  lock: {
    defaultMessage: "Lock",
    id: "fQ1jKCCGwH",
    description: "Button to lock the current CAT segment against edits",
  },
  unlock: {
    defaultMessage: "Unlock",
    id: "uG9evF+2Fa",
    description: "Button to unlock the current CAT segment so it can be edited",
  },
  lockedBanner: {
    defaultMessage: "This string is locked. Unlock it to edit.",
    id: "BLCf0utxhq",
    description: "Banner shown in the CAT editor when the current string is locked",
  },
  lockedAskToUnlock: {
    defaultMessage: "This string is locked. An admin or localization manager can unlock it.",
    id: "nebdQ6IGBW",
    description:
      "Shown on a locked string to people who have no Unlock button, when nobody knows who locked it",
  },
  lockedBy: {
    defaultMessage: "Locked by {name} on {date}",
    id: "Eh960hF4Ad",
    description:
      "Says who locked a string in the content editor, and when. The date is short, such as Dec 18",
  },
  lockTooltip: {
    defaultMessage: "Lock string to prevent edits",
    id: "IpKvraNyFr",
    description: "Tooltip and accessible label for the button that locks the current string",
  },
  unlockTooltip: {
    defaultMessage: "Unlock string to allow edits",
    id: "EyL7n26FZN",
    description: "Tooltip and accessible label for the button that unlocks the current string",
  },
  lockFailed: {
    defaultMessage: "Couldn't lock this string. Try again.",
    id: "RE4JE9tfGh",
    description: "Toast shown when locking a string fails",
  },
  unlockFailed: {
    defaultMessage: "Couldn't unlock this string. Try again.",
    id: "+LIrBrTL+B",
    description: "Toast shown when unlocking a string fails",
  },
});
