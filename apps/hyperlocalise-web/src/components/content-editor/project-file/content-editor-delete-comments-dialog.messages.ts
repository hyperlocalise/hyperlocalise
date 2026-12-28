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

export const contentEditorDeleteCommentsDialogMessages = defineMessages({
  title: {
    defaultMessage: "Delete comments on {count, plural, one {# string} other {# strings}}?",
    id: "4CZaksCyfu",
    description: "Title of the dialog that deletes the comments on the ticked strings for good",
  },
  description: {
    defaultMessage:
      "Comments in {language} are deleted for everyone, with their replies. Queries stay.",
    id: "VXOmbbP9wc",
    description:
      "Explains the dialog that deletes the comments on the ticked strings. The language is the one the editor translates into",
  },
  choice: {
    defaultMessage: "Comments to delete",
    id: "rMsK+VjL1b",
    description: "Name of the choice between resolved threads and all comments",
  },
  onlyResolved: {
    defaultMessage: "Resolved threads",
    id: "L7Pk/J7GMY",
    description: "Choice to delete only the comment threads that are resolved",
  },
  onlyResolvedDescription: {
    defaultMessage: "Threads that are still open stay.",
    id: "qpueMX6rtl",
    description: "Under the choice to delete only resolved comment threads",
  },
  all: {
    defaultMessage: "All comments",
    id: "tzE6reEbYt",
    description: "Choice to delete every comment, open or resolved",
  },
  allDescription: {
    defaultMessage: "Open threads are deleted too.",
    id: "GYbzYH4mfP",
    description: "Under the choice to delete every comment",
  },
  confirm: {
    defaultMessage: "Delete comments",
    id: "qrW0Fh2x/D",
    description: "Button that deletes the comments on the ticked strings",
  },
  deleting: {
    defaultMessage: "Deleting comments",
    id: "8OjrruXs1+",
    description:
      "Label beside a count of strings and a bar while the comments on many strings are deleted",
  },
  failed: {
    defaultMessage: "Couldn't delete the comments.",
    id: "wIMsvEhHGe",
    description: "Error when deleting the comments on the ticked strings fails. The reason follows",
  },
});
