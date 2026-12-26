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
"use client";

import { defineMessages } from "react-intl";

export const deleteMemoryEntryDialogMessages = defineMessages({
  confirmEntryDeleteTitle: {
    defaultMessage: "Delete this entry?",
    id: "gm6uOwd+br",
    description: "Title for confirming deletion of one translation memory entry",
  },
  confirmEntryDeleteBody: {
    defaultMessage:
      "Projects that use this memory stop getting it as a match. Files that are already translated don't change.",
    id: "YQ7JdMaa+C",
    description: "Explains the effect of deleting one translation memory entry",
  },
  confirmEntryDeleteAction: {
    defaultMessage: "Delete entry",
    id: "lN15Ki2JjJ",
    description: "Confirms deletion of one translation memory entry",
  },
  entryDeleteFailed: {
    defaultMessage: "Couldn't delete the entry",
    id: "JkNMsoY0H3",
    description: "Error in the question that deletes one translation memory entry",
  },
});
