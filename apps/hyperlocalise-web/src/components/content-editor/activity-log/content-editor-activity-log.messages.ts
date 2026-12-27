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

export const contentEditorActivityLogMessages = defineMessages({
  openAria: {
    defaultMessage: "Show file history",
    id: "VKSUwBYXlx",
    description: "Accessible label for the file editor activity log button",
  },
  title: {
    defaultMessage: "History",
    id: "GQ5xsRemOX",
    description: "Title for the file editor activity dialog",
  },
  description: {
    defaultMessage: "Changes to this file and its strings.",
    id: "VL1n4lhYVe",
    description: "Description for the file editor activity dialog",
  },
  allFilesDescription: {
    defaultMessage: "Changes to files and strings in this project.",
    id: "1Kqhhea0Ee",
    description: "Description for the All Files activity dialog",
  },
  emptyTitle: {
    defaultMessage: "No activity yet",
    id: "CrdjVes1wn",
    description: "Empty state title for the file editor activity dialog",
  },
  emptyDescription: {
    defaultMessage: "Approvals, comments, and file changes will appear here.",
    id: "kKTupKEcTR",
    description: "Empty state description for the file editor activity dialog",
  },
  emptyFiltered: {
    defaultMessage: "No activity matches these filters.",
    id: "am2yZTWydS",
    description: "In the file editor activity dialog when filters are set and nothing matches them",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "DS4spFMElU",
    description: "Button that removes all filters of the file editor activity dialog",
  },
  close: {
    defaultMessage: "Close",
    id: "K9YxbCh8vP",
    description: "Closes the file editor activity dialog",
  },
  loadError: {
    defaultMessage: "Couldn't load activity.",
    id: "bAmA5HukAY",
    description: "Error title when file editor activity fails to load",
  },
  segmentEmptyDescription: {
    defaultMessage: "Edits, approvals, and comments on this string will appear here.",
    id: "CJ7kzW0wpl",
    description: "Empty state description for the segment activity tab in the CAT details panel",
  },
  downloadFailed: {
    defaultMessage: "Couldn't download this version",
    id: "cja+6M8xsa",
    description: "In the history of a file, below the version whose download failed",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "l1mlJzFoj/",
    description: "Load more button for the file editor activity dialog",
  },
});
