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

export const contentEditorWorkspaceViewMessages = defineMessages({
  segmentPosition: {
    defaultMessage: "{position} / {total}",
    id: "8UnBVLcjgq",
    description: "Current segment index and total count in the compact CAT workspace header",
  },
  segmentPositionOpenEnded: {
    defaultMessage: "{position}+",
    id: "0x11s5ha3b",
    description: "Current segment index when more queue pages may exist and total count is unknown",
  },
  resizeFilesPanel: {
    defaultMessage: "Resize files panel",
    id: "35isho44eM",
    description: "Accessible name for the horizontal handle that resizes the CAT files panel",
  },
  showFilesPanel: {
    defaultMessage: "Show files panel",
    id: "fyzfb0jEn1",
    description: "Tooltip for the button that expands the collapsed CAT files panel",
  },
  hideFilesPanel: {
    defaultMessage: "Hide files panel",
    id: "eUJApGyjuF",
    description: "Tooltip for the button that collapses the CAT files panel",
  },
  nextUntranslatedNone: {
    defaultMessage: "No untranslated strings below this one",
    id: "wGrmp706Uc",
    description:
      "Notice after the Next untranslated string shortcut when every later string in the list is translated",
  },
  nextUntranslatedNotReached: {
    defaultMessage:
      "No untranslated string in the next {count, plural, one {# string} other {# strings}}",
    id: "6/MBD5M7y1",
    description:
      "Notice after the Next untranslated string shortcut when it stopped looking after reading this many later strings; there may be one further down",
  },
  nextUntranslatedTooFar: {
    defaultMessage:
      "The next untranslated string is {count, plural, one {# string} other {# strings}} further down",
    id: "usx3RTlksz",
    description:
      "Notice after the Next untranslated string shortcut when the next one is too far down a large file to scroll the list to it",
  },
  nextUntranslatedShowAll: {
    defaultMessage: "Show untranslated",
    id: "iHdz4y4JQA",
    description:
      "Button in the notice that the next untranslated string is far down; filters the list to untranslated strings",
  },
});
