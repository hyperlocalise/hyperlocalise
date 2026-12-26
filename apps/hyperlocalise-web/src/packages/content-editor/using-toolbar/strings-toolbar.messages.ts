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
  keyJobScope: {
    defaultMessage: "Showing the strings of one task",
    id: "ieniHtb4tT",
    description: "Notice above the queue when it is limited to a key job's strings",
  },
  newTaskHint: {
    defaultMessage: "Tick the strings for the new task, then choose More → Add to a task…",
    id: "cGEOyVkohh",
    description:
      "Notice above the queue when the editor was opened from the jobs page to make a task from strings",
  },
  newTaskHintDismiss: {
    defaultMessage: "Dismiss",
    id: "3Yr0O98xb/",
    description: "Hides the notice that explains how to make a task from strings",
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
  importing: {
    defaultMessage: "Importing the bilingual file",
    id: "89PTSDHC9i",
    description: "Label in the string list toolbar while a bilingual file is being imported",
  },
});
