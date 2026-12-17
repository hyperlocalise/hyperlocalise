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
  cancel: {
    defaultMessage: "Cancel",
    id: "xNKRIxpZNr",
    description: "Button that closes a split or join dialog without changing anything",
  },
  discardTitle: {
    defaultMessage: "Discard existing work?",
    id: "wBgMrwekrK",
    description: "Title of the dialog asking before a split or join deletes translations",
  },
  discardDescription: {
    defaultMessage:
      "The segments this replaces have translations in {localeCount, plural, one {# language} other {# languages}}. They are deleted, with their history, and the new segments start untranslated.",
    id: "BuLiFVqPmZ",
    description:
      "Body of the dialog asking before a split or join deletes the replaced segments' translations",
  },
  discardCommentsDescription: {
    defaultMessage:
      "The segments this replaces have {commentCount, plural, one {# comment} other {# comments}}. They are deleted, with the segments' history.",
    id: "KgozDAjrVV",
    description:
      "Body of the dialog asking before a split or join deletes the replaced segments' comments",
  },
  discardBothDescription: {
    defaultMessage:
      "The segments this replaces have translations in {localeCount, plural, one {# language} other {# languages}}, and comments. They are deleted, with their history, and the new segments start untranslated.",
    id: "FrsWFDcgdH",
    description:
      "Body of the dialog asking before a split or join deletes the replaced segments' translations and comments",
  },
  discardLocales: {
    defaultMessage: "Languages: {locales}",
    id: "x7b44JPtai",
    description: "List of the languages whose translations a split or join deletes",
  },
  discardConfirm: {
    defaultMessage: "Discard and continue",
    id: "7OeiORHsPt",
    description: "Button that deletes the existing work and splits or joins the segments",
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
});
