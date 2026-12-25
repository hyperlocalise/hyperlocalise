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

export const releasesStatesMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Releases",
    id: "/6PHq0TbLM",
    description: "Heading of the project Releases page",
  },
  accessDeniedTitle: {
    defaultMessage: "You don't have access to this section",
    id: "C5CqwORM0c",
    description: "Title shown on a Releases page section the member is not allowed to view",
  },
  accessDeniedDescription: {
    defaultMessage: "Ask a workspace admin for access.",
    id: "y0nE7U3AQm",
    description: "Description shown on a Releases page section the member is not allowed to view",
  },
  loadError: {
    defaultMessage: "We couldn't load this section.",
    id: "3ehAN/aCWv",
    description: "Error title for a Releases page section that failed to load",
  },
  loadErrorDescription: {
    defaultMessage: "Your current releases are not affected. Try again.",
    id: "dP+XQub+5g",
    description: "Error description for a Releases page section that failed to load",
  },
  noMatchesTitle: {
    defaultMessage: "No matches",
    id: "PfIJy2GQOf",
    description: "Title shown when the Releases page filters match nothing",
  },
  noMatchesDescription: {
    defaultMessage: "Try another search or clear the filters.",
    id: "MX0G4+cLo3",
    description: "Description shown when the Releases page filters match nothing",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "ffklsD9zc7",
    description: "Button that resets the filters on the Releases page",
  },
  paginationLabel: {
    defaultMessage: "Pagination",
    id: "o3p71/uZL5",
    description: "Accessible label for the Releases page pagination controls",
  },
  paginationSummary: {
    defaultMessage: "{start}–{end} of {total}",
    id: "e1B3gUK8Pv",
    description: "Range of rows shown on the current page of a Releases page table",
  },
  previousPage: {
    defaultMessage: "Previous page",
    id: "2ZgeAgNXl3",
    description: "Button that shows the previous page of a Releases page table",
  },
  nextPage: {
    defaultMessage: "Next page",
    id: "TXSylA6G5j",
    description: "Button that shows the next page of a Releases page table",
  },
});
