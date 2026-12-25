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

export const memoryLibraryTotalsMessages = defineMessages({
  memories: {
    id: "WC8bfnSE49",
    defaultMessage: "Memories",
    description: "Figure above the translation memory library: how many memories there are",
  },
  memoriesBySource: {
    id: "wNe5iXiRCc",
    defaultMessage: "{native, number} workspace · {external, number} provider-managed",
    description:
      "Below the number of translation memories: how many the workspace owns, and how many a connected TMS manages",
  },
  workspaceMemoriesOnly: {
    id: "Vu5ziy7c7z",
    defaultMessage: "Without the memories of {provider}",
    description:
      "Below the number of translation memories, when the connected TMS did not list its own",
  },
  units: {
    id: "Z8qYmqS7sa",
    defaultMessage: "Translation units",
    description: "Figure above the translation memory library: translation units in all memories",
  },
  uncountedMemories: {
    id: "hrR5lhoa8M",
    defaultMessage:
      "{count, plural, one {Without # memory that reports no count} other {Without # memories that report no count}}",
    description:
      "Below the number of translation units, when a TMS does not say how many some memories have",
  },
  projects: {
    id: "iWREfv5bks",
    defaultMessage: "Connected projects",
    description:
      "Figure above the translation memory library: how many projects use at least one memory",
  },
  projectsWithoutProvider: {
    id: "c/yvMsrB4g",
    defaultMessage: "Without the projects in {provider}",
    description:
      "Below the number of connected projects, because the connected TMS does not list which of its projects use its memories",
  },
  loadFailed: {
    id: "F/+umdP9KY",
    defaultMessage: "The totals did not load.",
    description: "Shown instead of the totals of the translation memory library",
  },
});
