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

export const branchFilterMessages = defineMessages({
  branchLabel: {
    defaultMessage: "Branch",
    id: "CcVS59OdBs",
    description: "Name of the select for the branch whose files are shown, for screen readers",
  },
  allBranches: {
    defaultMessage: "All branches",
    id: "IC7HPRYydx",
    description: "Option and placeholder to show files from all branches",
  },
  branchWithTitle: {
    defaultMessage: "{title} ({name})",
    id: "LjtFEh0HMb",
    description: "Branch option showing display title and branch name",
  },
});
