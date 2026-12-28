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

export const contentEditorQueueEmptyStateMessages = defineMessages({
  activeFilter: {
    defaultMessage: "Filter: {filter}",
    id: "/tHTyQuOA2",
    description:
      "In the editor's empty string list, names the quick filter that is on, such as Reviewed",
  },
  activeFilterWithQualifier: {
    defaultMessage: "Filter: {filter}, {qualifier}",
    id: "2GgWqj6bmM",
    description:
      "In the editor's empty string list, names the quick filter that is on and its option, such as QA issues, Placeholders",
  },
  activeSearch: {
    defaultMessage: "Search: “{search}”",
    id: "Ys2EIOfE0j",
    description: "In the editor's empty string list, quotes the search that is on",
  },
  activeWholeWordSearch: {
    defaultMessage: "Whole word: “{search}”",
    id: "IgohjvSXFf",
    description:
      "In the editor's empty string list, quotes the search that is on when it finds whole words only",
  },
  activeRegexSearch: {
    defaultMessage: "Regular expression: “{search}”",
    id: "sMp3HJuTLb",
    description:
      "In the editor's empty string list, quotes the search that is on when it is a regular expression",
  },
  activeStatuses: {
    defaultMessage: "Status: {statuses}",
    id: "7ERKW4ht/P",
    description:
      "In the editor's empty string list, names the statuses the list is filtered by, such as Untranslated or Needs review",
  },
  activeCommentText: {
    defaultMessage: "Comments: “{text}”",
    id: "ENunqvK/SK",
    description: "In the editor's empty string list, quotes the words looked for in comments",
  },
  searchComments: {
    defaultMessage: "Search in comments",
    id: "P6BYOQBtvk",
    description:
      "Button in the editor's empty string list, after a search that found nothing, that looks for the same words in the comments on the strings",
  },
  activeTags: {
    defaultMessage: "{count, plural, one {Tag} other {Tags}}: {tags}",
    id: "KxLUKgm8Ys",
    description: "In the editor's empty string list, lists the tags the list is filtered by",
  },
  activeAdvanced: {
    defaultMessage: "{count, plural, one {# more filter} other {# more filters}}",
    id: "Kk+S1B3I5U",
    description:
      "In the editor's empty string list, counts the other filters set in the Filters dialog",
  },
  activeFiltersAria: {
    defaultMessage: "Filters on",
    id: "9xbZIXuOQa",
    description: "Accessible name of the list of filters on, in the editor's empty string list",
  },
  reset: {
    defaultMessage: "Reset filters",
    id: "0CvDcz35zY",
    description:
      "Button in the editor's empty string list that turns off the filter, search and tags and shows every string",
  },
});
