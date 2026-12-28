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

export const contentEditorFindContextMessages = defineMessages({
  retryContext: {
    defaultMessage: "Try again",
    id: "42CwR6mz/A",
    description: "Runs the repository context lookup again after it failed",
  },
  refreshContext: {
    defaultMessage: "Refresh context",
    id: "dIpX2t1U6p",
    description: "Re-runs the repository context lookup once context has been found",
  },
});

export const findContextButtonMessages = defineMessages({
  findContextTitle: {
    defaultMessage: "Look up where this string appears in the connected repository",
    id: "BnZ3uPwDP7",
    description: "Tooltip for the find repository context button when available",
  },
  findContextUnavailableTitle: {
    defaultMessage: "Repository context lookup is not available",
    id: "jSRe68HWab",
    description: "Tooltip for the find repository context button when unavailable",
  },
  findContextNoRepositoryTitle: {
    defaultMessage:
      "This project has no code repository. Connect one in the project settings to look up where strings appear.",
    id: "8tHdSQcZWB",
    description:
      "Tooltip for the disabled find repository context button when the project has no connected repository",
  },
  findingContext: {
    defaultMessage: "Finding context…",
    id: "rjJJmHDMJh",
    description: "Loading label while repository context is being looked up",
  },
  findContext: {
    defaultMessage: "Find context",
    id: "/MBsvL6JVH",
    description: "Button to look up repository context for the current string",
  },
  refreshContextTitle: {
    defaultMessage: "Re-run repository context lookup for this string",
    id: "746kT0UVrs",
    description: "Tooltip for refreshing repository context for the current string",
  },
});
