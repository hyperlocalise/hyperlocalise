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

export const issueBulkActionBarMessages = defineMessages({
  assign: {
    defaultMessage: "Assign",
    id: "pNAbj0ztLi",
    description: "Bulk action to assign selected issues",
  },
  unassign: {
    defaultMessage: "Unassign",
    id: "aQgD9ppYhP",
    description: "Bulk action to unassign selected issues",
  },
  setStatus: {
    defaultMessage: "Status",
    id: "xRY53GWVL8",
    description: "Bulk action menu label to change status on selected issues",
  },
  setPriority: {
    defaultMessage: "Priority",
    id: "+Q1YYBcFG/",
    description: "Bulk action menu label to change priority on selected issues",
  },
  setIssueType: {
    defaultMessage: "Type",
    id: "q+vOWtU/QG",
    description: "Bulk action menu label to change issue type on selected issues",
  },
  assignDisabledMixedProjects: {
    defaultMessage: "Assign works when the selected queries belong to one project",
    id: "77E0A53DG+",
    description: "Tooltip when bulk assign is disabled for a multi-project selection",
  },
  selectionLimitReached: {
    defaultMessage: "You can select at most {max} queries",
    id: "+bNZFPn2ou",
    description: "Shown when the query bulk selection limit is reached",
  },
  bulkUpdated: {
    defaultMessage: "{count, plural, one {# query updated} other {# queries updated}}",
    id: "FiEVrsVAC2",
    description: "In the bar for selected queries, after a bulk change: how many it changed",
  },
  bulkSkipped: {
    defaultMessage:
      "{count, plural, one {# query couldn't take this change and is still selected} other {# queries couldn't take this change and are still selected}}",
    id: "RbdHBpZqg4",
    description: "In the bar for selected queries, after a bulk change that some of them refused",
  },
  bulkStopped: {
    defaultMessage:
      "{count, plural, one {Stopped. # query was changed. The rest are still selected.} other {Stopped. # queries were changed. The rest are still selected.}}",
    id: "EFJA6eB5xF",
    description: "In the bar for selected queries, after the person stops a bulk change part way",
  },
  bulkFailed: {
    defaultMessage: "Couldn't update the selected queries",
    id: "BsV/yYYnSx",
    description: "In the bar for selected queries, when a request for a bulk change failed",
  },
  bulkPending: {
    defaultMessage: "{count, plural, one {Updating # query} other {Updating # queries}}",
    id: "GZyX5OL0Vu",
    description: "Shown in the bar for selected queries while a bulk change is saved",
  },
  rowSelectAria: {
    defaultMessage: "Select issue {title}",
    id: "82drjDfpox",
    description: "Accessible label for selecting an issue row for bulk actions",
  },
});
