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

export const memoryCleanupSubmenuMessages = defineMessages({
  cleanupLabel: {
    defaultMessage: "Clean up",
    id: "iegB0PoeA5",
    description: "Button that opens translation memory clean-up actions",
  },
  cleanupDrafts: {
    defaultMessage: "Review drafts ({count})",
    id: "jMpcxY8WMu",
    description: "Clean-up action that shows draft translation memory entries to approve or reject",
  },
  cleanupDiffering: {
    defaultMessage: "Same text, different translations",
    id: "AwpTcWV7/x",
    description:
      "Clean-up action that opens the texts with more than one translation, to choose one of them",
  },
  cleanupOrphans: {
    defaultMessage: "No longer in a project",
    id: "rQl99Il1JI",
    description: "Clean-up action that opens the entries whose source text no project has any more",
  },
  cleanupRejected: {
    defaultMessage: "Delete rejected entries ({count})",
    id: "oIp1sAFGf9",
    description:
      "Clean-up action that deletes every rejected translation memory entry after confirmation",
  },
  cleanupSameAsSource: {
    defaultMessage: "Delete entries that copy the source ({count})",
    id: "pSy6WUxje1",
    description:
      "Clean-up action that deletes every entry whose translation equals its source text, after confirmation",
  },
});
