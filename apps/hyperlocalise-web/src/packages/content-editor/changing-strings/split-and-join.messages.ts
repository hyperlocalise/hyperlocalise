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

export const contentEditorSegmentEditsMessages = defineMessages({
  splitAction: {
    defaultMessage: "Split segment…",
    id: "QpgE1eIeIN",
    description: "Segment menu item that opens the dialog for splitting a segment in two",
  },
  joinAction: {
    defaultMessage: "Join with next segment",
    id: "smhKxvqPBa",
    description: "Segment menu item that joins a segment with the next one in the file",
  },
  splitTitle: {
    defaultMessage: "Split segment",
    id: "1B9emZHDDc",
    description: "Title of the dialog for choosing where to split a segment",
  },
  splitDescription: {
    defaultMessage:
      "Choose where the second segment starts. Click a word, or use the arrow keys and press Enter. The split applies to every language.",
    id: "mwYAJZF+xu",
    description: "Instructions in the dialog for choosing where to split a segment",
  },
  splitJoinedDescription: {
    defaultMessage:
      "This segment joins paragraphs, so it splits only where they meet (¶). Choose the paragraph where the second segment starts.",
    id: "wW+58x1JTm",
    description: "Instructions in the split dialog for a segment made by joining paragraphs",
  },
  splitPointsLabel: {
    defaultMessage: "Where to split",
    id: "+TZKDh2lcg",
    description: "Accessible label of the list of places a segment can be split",
  },
  noSplitPoints: {
    defaultMessage: "This segment has no place to split: each part needs text of its own.",
    id: "q787gzJK5+",
    description: "Shown in the split dialog when a segment cannot be split anywhere",
  },
  splitConfirm: {
    defaultMessage: "Split",
    id: "fgVYYqL0jf",
    description: "Button that splits the segment at the chosen point",
  },
  splitDone: {
    defaultMessage: "Segment split",
    id: "VZwDTB9/+l",
    description: "Toast after a segment was split in two",
  },
  joinDone: {
    defaultMessage: "Segments joined",
    id: "Fs+5+VkN/9",
    description: "Toast after a segment was joined with the next one",
  },
  splitFailed: {
    defaultMessage: "Couldn't split the segment",
    id: "jgx7WL3yyZ",
    description: "In the split dialog, when the segment was not split. The reason follows",
  },
  joinFailed: {
    defaultMessage: "Couldn't join the segments",
    id: "0cM7H6h+zh",
    description: "Under a segment that was not joined with the next one. The reason follows",
  },
  close: {
    defaultMessage: "Close",
    id: "GBgjlY02Yf",
    description: "Button that closes the split dialog when the segment can't be split",
  },
  splitPosition: {
    defaultMessage: "Place {current, number} of {total, number}",
    id: "X+btmic9Mm",
    description: "Below the text in the split dialog: which of the possible places is chosen",
  },
});
