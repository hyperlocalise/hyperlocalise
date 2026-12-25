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

export const stringHeaderMessages = defineMessages({
  previousSegmentAria: {
    defaultMessage: "Previous segment",
    id: "fXIJvHCrL6",
    description: "Accessible label for the previous segment navigation button",
  },
  nextSegmentAria: {
    defaultMessage: "Next segment",
    id: "7+I/+6Aeqq",
    description: "Accessible label for the next segment navigation button",
  },
  previousSegmentTitle: {
    defaultMessage: "Previous segment ({shortcut})",
    id: "VGayu+ZFkL",
    description: "Tooltip for the previous segment navigation button",
  },
  nextSegmentTitle: {
    defaultMessage: "Next segment ({shortcut})",
    id: "kHLqanH9yi",
    description: "Tooltip for the next segment navigation button",
  },
  segmentPosition: {
    defaultMessage: "{position} / {total}",
    id: "uadZLjPGYZ",
    description: "Current segment index and total count in the CAT editor header",
  },
  unsavedChanges: {
    defaultMessage: "Unsaved",
    id: "RSN+J7hbqE",
    description: "Badge shown when the current segment has unsaved target edits",
  },
});
