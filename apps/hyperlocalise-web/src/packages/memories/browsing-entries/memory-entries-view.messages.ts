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

export const memoryEntriesViewMessages = defineMessages({
  sectionTitle: {
    defaultMessage: "Translation entries",
    id: "tY++AbaUwd",
    description: "Heading above the translation memory entry list",
  },
  sectionEntryCount: {
    defaultMessage: "{total, plural, one {# entry} other {# entries}}",
    id: "ScdjbVa35l",
    description: "Number of entries in the translation memory list when no filter is set",
  },
  sectionMatchCount: {
    defaultMessage:
      "{total, plural, one {# match} other {# matches}} of {entryCount, number} entries",
    id: "0bF5e84anX",
    description:
      "Number of entries matching the filters out of all entries in the translation memory",
  },
  loadingAria: {
    defaultMessage: "Loading translation memory entries",
    id: "Yt7zrC9Btd",
    description: "Accessible label for the translation memory entry loading state",
  },
  statusLoading: {
    defaultMessage: "Loading entries",
    id: "mRzD1p2FiB",
    description: "Live status announced while translation memory entries are loading",
  },
  statusCount: {
    defaultMessage: "{total, plural, one {# matching entry} other {# matching entries}}",
    id: "q7oSHUgy5r",
    description: "Live status announcing how many translation memory entries match the query",
  },
  empty: {
    defaultMessage: "No entries match this search.",
    id: "UBL2U2Jzs0",
    description: "Empty state when translation memory entry search returns no rows",
  },
  emptyNoFilters: {
    defaultMessage: "No entries yet.",
    id: "nYl8yPSIEu",
    description: "Empty state when a translation memory has no entries",
  },
  entriesTable: {
    defaultMessage: "Translation memory entries",
    id: "LtKweErALo",
    description: "Name of the table of translation memory entries, read out by screen readers",
  },
  sourceColumn: {
    defaultMessage: "Source",
    id: "b3/pZ9CaMf",
    description: "Column header for source text in the translation memory entry list",
  },
  targetColumn: {
    defaultMessage: "Translation",
    id: "gTC2Ff737D",
    description: "Column header for translated text in the translation memory entry list",
  },
  sourceColumnWithLocale: {
    defaultMessage: "Source · {locale}",
    id: "1aPolC1+z5",
    description: "Column header for source text, with the locale every listed entry shares",
  },
  targetColumnWithLocale: {
    defaultMessage: "Translation · {locale}",
    id: "NDH7xB9KCQ",
    description: "Column header for translated text, with the locale every listed entry shares",
  },
  reviewColumn: {
    defaultMessage: "Review",
    id: "KJawijx5bo",
    description: "Column header for the review state of translation memory entries",
  },
  originColumn: {
    defaultMessage: "Origin",
    id: "yhxXmogJc/",
    description: "Column header for where translation memory entries came from",
  },
  updatedColumn: {
    defaultMessage: "Modified",
    id: "uWeDr9GJ+P",
    description: "Column header for when translation memory entries last changed",
  },
  usedColumn: {
    defaultMessage: "Used",
    id: "qU5hxPqQ45",
    description: "Column header for how many times a translation memory entry was suggested",
  },
  actionsColumn: {
    defaultMessage: "Actions",
    id: "LPgJ9EdbIk",
    description: "Hidden column header for the actions menu of each translation memory entry",
  },
  entryActionsAria: {
    defaultMessage: "Actions for {sourceText}",
    id: "zvMYm7EtNW",
    description: "Accessible label for the actions menu of one translation memory entry",
  },
  selectEntryAria: {
    defaultMessage: "Select entry {sourceText}",
    id: "Gwl9Xy1ZJk",
    description: "Accessible label for selecting a translation memory entry",
  },
  selectAllAria: {
    defaultMessage: "Select all visible entries",
    id: "7hdb/IRr/l",
    description: "Accessible label for selecting every visible translation memory entry",
  },
  editEntry: {
    defaultMessage: "Edit",
    id: "fnnzeRJcnZ",
    description: "Button to edit a translation memory entry",
  },
  deleteEntry: {
    defaultMessage: "Delete",
    id: "4mAN6mkTxq",
    description: "Button to delete a translation memory entry",
  },
  showingCount: {
    defaultMessage:
      "Showing {shown} of {total, plural, one {# matching entry} other {# matching entries}}",
    id: "YOh+BFQwr3",
    description:
      "Footer of the translation memory entry list with how many entries this page shows",
  },
  previousPage: {
    defaultMessage: "Previous",
    id: "GRBZS77KwX",
    description: "Button to go to the previous translation memory entry page",
  },
  nextPage: {
    defaultMessage: "Next",
    id: "e+ec0C7jOE",
    description: "Button to go to the next translation memory entry page",
  },
  approveSelected: {
    defaultMessage: "Approve",
    id: "eTWHD/yEhf",
    description: "Bulk action that approves selected translation memory drafts",
  },
  rejectSelected: {
    defaultMessage: "Reject",
    id: "SRM30InJ7k",
    description: "Bulk action that rejects selected translation memory drafts",
  },
  returnSelectedToDraft: {
    defaultMessage: "Return to draft",
    id: "bszYfy//qN",
    description: "Bulk action that sends selected translation memory entries back to draft",
  },
  exportSelected: {
    defaultMessage: "Export selected",
    id: "nyshrvSiK1",
    description: "Opens the dialog that exports the selected translation memory entries",
  },
  deleteSelected: {
    defaultMessage: "Delete",
    id: "A5dcvslo0S",
    description:
      "Bulk action that deletes the selected translation memory entries, after a confirmation",
  },
  bulkApproving: {
    defaultMessage: "Approving entries",
    id: "In8UYJXmhI",
    description: "Label beside the count while translation memory entries are approved in bulk",
  },
  bulkRejecting: {
    defaultMessage: "Rejecting entries",
    id: "nu1vcPI3Bv",
    description: "Label beside the count while translation memory entries are rejected in bulk",
  },
  bulkReturningToDraft: {
    defaultMessage: "Returning entries to draft",
    id: "XPIZqEO1jj",
    description:
      "Label beside the count while translation memory entries are sent back to draft in bulk",
  },
  filterByCreator: {
    defaultMessage: "Filter by creator",
    id: "IiixLmh3Z0",
    description: "Button that applies the current entry creator as a filter",
  },
  filterByBatch: {
    defaultMessage: "Filter by import batch",
    id: "M2MpuB71Nj",
    description: "Button that applies the current entry import batch as a filter",
  },
});
