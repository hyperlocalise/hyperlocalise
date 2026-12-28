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

export const libraryMessages = defineMessages({
  viewWorkspace: {
    defaultMessage: "Entire workspace",
    id: "INfNObIYYl",
    description: "View of a shared Hyperlab library with every item",
  },
  viewProject: {
    defaultMessage: "Used in this project",
    id: "5EBwexpXiT",
    description: "View of a shared Hyperlab library with items an experiment of this project uses",
  },
  viewUnused: {
    defaultMessage: "Unused",
    id: "tQqfinZdTT",
    description: "View of a shared Hyperlab library with items no experiment uses",
  },
  filterState: {
    defaultMessage: "Experiment status",
    id: "93CBe/pWdQ",
    description: "Filter of a Hyperlab library by the status of the experiments that use an item",
  },
  filterSearch: {
    defaultMessage: "Search",
    id: "6DFNRt5PJL",
    description: "Label of the active search text in a Hyperlab library",
  },
  noMatches: {
    defaultMessage: "Nothing matches this view",
    id: "7YZ/ErJUBZ",
    description: "Shown when the filters of a Hyperlab library hide every item",
  },
  noMatchesHint: {
    defaultMessage: "Change the view, the filters or the search.",
    id: "HN0z2PXFAC",
    description: "Hint when the filters of a Hyperlab library hide every item",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "JDJcjHKwSU",
    description: "Clears the filters of a Hyperlab library",
  },
});
