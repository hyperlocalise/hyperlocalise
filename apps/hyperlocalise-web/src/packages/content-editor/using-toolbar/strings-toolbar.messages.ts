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

export const stringsToolbarMessages = defineMessages({
  searchPlaceholder: {
    defaultMessage: "Search key, source, or translation…",
    id: "extNy23p4p",
    description: "Placeholder for CAT queue search input",
  },
  searchAria: {
    defaultMessage: "Search strings by key, source text, or translation",
    id: "XVqv2BTGC8",
    description: "Accessible label for CAT queue search input",
  },
  wholeWord: {
    defaultMessage: "Whole words only",
    id: "4F1SAsAZuK",
    description:
      "Toggle in the editor's search box that leaves out matches inside longer words, so cat doesn't find catalog",
  },
  regex: {
    defaultMessage: "Regular expression",
    id: "Xo/+zctx1g",
    description:
      "Toggle in the editor's search box that reads the search as a regular expression, so colou?r finds color and colour",
  },
  invalidRegex: {
    defaultMessage:
      "This is not a valid regular expression. Lookahead, lookbehind and backreferences are not supported.",
    id: "STprLmmbVe",
    description:
      "Error under the editor's search box when the search is not a valid regular expression",
  },
  keyJobScope: {
    defaultMessage: "Showing the strings of one job",
    id: "9oJC3K5e+D",
    description: "Notice above the queue when it is limited to a key job's strings",
  },
  newTaskHint: {
    defaultMessage: "Tick the strings for the new job, then choose More → Add to a job…",
    id: "Y/BoIfcu32",
    description:
      "Notice above the queue when the editor was opened from the jobs page to make a job from strings",
  },
  newTaskHintDismiss: {
    defaultMessage: "Dismiss",
    id: "68qnEd1tGR",
    description: "Hides the notice that explains how to make a job from strings",
  },
  keyJobShowAll: {
    defaultMessage: "Show all strings",
    id: "3utulgy/hh",
    description: "Leaves the key job view and shows every string of the project",
  },
});

export const fileProgressMessages = defineMessages({
  preparingDownload: {
    defaultMessage: "Preparing the download",
    id: "kKOHr3KJ8a",
    description: "Label in the string list toolbar while the filtered view is being exported",
  },
  copying: {
    defaultMessage: "Copying the translation",
    id: "8BhacDITbp",
    description:
      "Label in the string list toolbar while every translation of the file is being read to copy them",
  },
  importing: {
    defaultMessage: "Importing the bilingual file",
    id: "89PTSDHC9i",
    description: "Label in the string list toolbar while a bilingual file is being imported",
  },
});
