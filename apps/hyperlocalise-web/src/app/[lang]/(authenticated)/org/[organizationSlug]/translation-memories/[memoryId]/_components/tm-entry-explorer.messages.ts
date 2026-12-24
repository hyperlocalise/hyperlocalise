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

export const tmEntryExplorerMessages = defineMessages({
  searchLabel: {
    defaultMessage: "Search source and target text",
    id: "XBIwe6jLdQ",
    description: "Accessible label for the translation memory entry search field",
  },
  searchPlaceholder: {
    defaultMessage: "Search source or target text",
    id: "4aTkFyER33",
    description: "Placeholder for the translation memory entry search field",
  },
  filterButton: {
    defaultMessage: "Filters",
    id: "cq8+wKJLJG",
    description: "Button that opens translation memory entry filters",
  },
  filterButtonWithCount: {
    defaultMessage: "Filters ({count})",
    id: "KhRVjtTnTz",
    description: "Filter button label when translation memory entry filters are active",
  },
  filterPopoverTitle: {
    defaultMessage: "Filter entries",
    id: "V3RuMxqgSZ",
    description: "Title of the translation memory entry filter popover",
  },
  moreFilters: {
    defaultMessage: "More filters",
    id: "nB+L57AhlH",
    description: "Expands additional translation memory entry filters",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source locale",
    id: "aa15mSwX4W",
    description: "Label for the source locale filter",
  },
  targetLocaleLabel: {
    defaultMessage: "Target locale",
    id: "C4Rv6cR7my",
    description: "Label for the target locale filter",
  },
  reviewStatusLabel: {
    defaultMessage: "Review state",
    id: "CFK4BGiWin",
    description: "Label for the review status filter",
  },
  originLabel: {
    defaultMessage: "Origin",
    id: "n7fzXxI33N",
    description: "Label for the origin filter",
  },
  providerLabel: {
    defaultMessage: "Provider",
    id: "jgywbYAAhH",
    description: "Label for the provider filter",
  },
  creatorLabel: {
    defaultMessage: "Creator",
    id: "EaYWwlX+vF",
    description: "Label for the creator filter",
  },
  creatorPlaceholder: {
    defaultMessage: "Creator user ID",
    id: "6vcGtoPKc6",
    description: "Placeholder for the creator user ID filter",
  },
  modifiedFromLabel: {
    defaultMessage: "Modified from",
    id: "7aOYNlbDse",
    description: "Label for the modified-from date filter",
  },
  modifiedToLabel: {
    defaultMessage: "Modified to",
    id: "VvUOA2CC3F",
    description: "Label for the modified-to date filter",
  },
  importBatchLabel: {
    defaultMessage: "Import batch",
    id: "3Gmldz+Qzp",
    description: "Label for the import batch filter",
  },
  importBatchPlaceholder: {
    defaultMessage: "Import batch ID",
    id: "nxVF3ARuwj",
    description: "Placeholder for the import batch ID filter",
  },
  anyValue: {
    defaultMessage: "Any",
    id: "HIVm1saP2n",
    description: "Option that clears a translation memory entry filter",
  },
  sortByLabel: {
    defaultMessage: "Sort by",
    id: "cTgMLHmn1U",
    description: "Accessible label for the translation memory entry sort field",
  },
  orderLabel: {
    defaultMessage: "Order",
    id: "x5RsQtpxzS",
    description: "Accessible label for the translation memory entry sort direction",
  },
  sortCreatedAt: {
    defaultMessage: "Created",
    id: "ENzJH/YOAt",
    description: "Sort option for translation memory entry created time",
  },
  sortUpdatedAt: {
    defaultMessage: "Modified",
    id: "8UVXVLYDSf",
    description: "Sort option for translation memory entry modified time",
  },
  sortDirDesc: {
    defaultMessage: "Newest first",
    id: "NczS6RXjPB",
    description: "Descending sort direction for translation memory entries",
  },
  sortDirAsc: {
    defaultMessage: "Oldest first",
    id: "N5Oh6UkBrk",
    description: "Ascending sort direction for translation memory entries",
  },
  reviewApproved: {
    defaultMessage: "Approved",
    id: "yDRqU0S/W9",
    description: "Approved review status for a translation memory entry",
  },
  reviewPending: {
    defaultMessage: "Draft",
    id: "rHzxDmrDRL",
    description: "Draft review status for an unreviewed translation memory entry",
  },
  reviewRejected: {
    defaultMessage: "Rejected",
    id: "vch5agnkDa",
    description: "Rejected review status for a translation memory entry",
  },
  originManual: {
    defaultMessage: "Manual",
    id: "EcDz2IQknb",
    description: "Manual origin for a translation memory entry",
  },
  originImport: {
    defaultMessage: "Import",
    id: "biOvOrRTZF",
    description: "Import origin for a translation memory entry",
  },
  originSync: {
    defaultMessage: "Sync",
    id: "gBuKJZ8SD6",
    description: "Sync origin for a translation memory entry",
  },
  originFileJob: {
    defaultMessage: "Translation job",
    id: "IrifQRmlhp",
    description: "Origin for entries written by a file translation job",
  },
  originApprovedJob: {
    defaultMessage: "Approved project",
    id: "/Z40OYzdZ/",
    description: "Origin for entries promoted from approved project translations",
  },
  chipSameAsSource: {
    defaultMessage: "Same as source",
    id: "0yPPbm/1Fr",
    description: "Chip label for the same-as-source cleanup filter",
  },
  cleanupLabel: {
    defaultMessage: "Clean up",
    id: "iegB0PoeA5",
    description: "Button that opens translation memory clean-up actions",
  },
  reviewTabApproved: {
    defaultMessage: "Approved",
    id: "aXHtAAiYW+",
    description: "View that shows approved translation memory entries",
  },
  displayButton: {
    defaultMessage: "Display",
    id: "M4Yd1/Z8j1",
    description: "Icon button that opens the sort options for translation memory entries",
  },
  cleanupDrafts: {
    defaultMessage: "Review drafts ({count})",
    id: "jMpcxY8WMu",
    description: "Clean-up action that shows draft translation memory entries to approve or reject",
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
  selectedCount: {
    defaultMessage: "{count, plural, one {# entry selected} other {# entries selected}}",
    id: "JDkt9d7WYh",
    description: "Selection bar text for translation memory entries selected on this page",
  },
  clearSelection: {
    defaultMessage: "Clear selection",
    id: "totGtJ9FrI",
    description: "Clears selected translation memory entries",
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
  confirmBulkDeleteTitle: {
    defaultMessage: "{count, plural, one {Delete # entry?} other {Delete # entries?}}",
    id: "3sLfmIRDwi",
    description: "Title of the dialog that confirms deleting translation memory entries",
  },
  confirmBulkDeleteBody: {
    defaultMessage:
      "{count, plural, one {This permanently deletes the selected entry from this memory. This can't be undone.} other {This permanently deletes the # selected entries from this memory. This can't be undone.}}",
    id: "WeieLFtX99",
    description: "Body of the dialog that confirms deleting selected translation memory entries",
  },
  confirmBulkDeleteAction: {
    defaultMessage: "{count, plural, one {Delete # entry} other {Delete # entries}}",
    id: "bMfn0cSAQM",
    description: "Button that confirms deleting translation memory entries",
  },
  confirmEntryDeleteTitle: {
    defaultMessage: "Delete this entry?",
    id: "gm6uOwd+br",
    description: "Title for confirming deletion of one translation memory entry",
  },
  confirmEntryDeleteBody: {
    defaultMessage: "This permanently deletes this translation pair from the memory.",
    id: "Ouf2KQDhYS",
    description: "Explains the effect of deleting one translation memory entry",
  },
  confirmEntryDeleteAction: {
    defaultMessage: "Delete entry",
    id: "lN15Ki2JjJ",
    description: "Confirms deletion of one translation memory entry",
  },
  cancelBulkDelete: {
    defaultMessage: "Cancel",
    id: "kMySdc7EDT",
    description: "Cancels bulk deletion of translation memory entries",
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
  bulkReviewFailed: {
    defaultMessage: "Unable to update the selected entries.",
    id: "7BNesLRShh",
    description: "Error shown when bulk translation memory review fails",
  },
  bulkDeleting: {
    defaultMessage: "{count, plural, one {Deleting # entry…} other {Deleting # entries…}}",
    id: "8JnM/sOGo5",
    description: "Label on the delete button while translation memory entries are being deleted",
  },
  bulkDeletingHint: {
    defaultMessage:
      "Entries are deleted in batches. If you stop, entries already deleted stay deleted.",
    id: "6fDvjAhTr8",
    description: "Shown in the delete dialog while a bulk translation memory delete is running",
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
  bulkReviewStopped: {
    defaultMessage:
      "{count, plural, one {Stopped after updating # entry} other {Stopped after updating # entries}}",
    id: "FNQIyzX++c",
    description: "Toast after a bulk translation memory approve or reject is stopped part way",
  },
  bulkReviewInterrupted: {
    defaultMessage:
      "{count, plural, one {# entry was updated before this failed: {reason}} other {# entries were updated before this failed: {reason}}}",
    id: "mKLonMpCen",
    description:
      "Error toast when a bulk translation memory approve or reject fails after some batches were saved",
  },
  bulkDeleteInterrupted: {
    defaultMessage:
      "{count, plural, one {# entry was deleted before this failed: {reason}} other {# entries were deleted before this failed: {reason}}}",
    id: "ojJyWWk8Mw",
    description:
      "Error toast when a bulk translation memory delete fails after some batches were deleted",
  },
  bulkDeletingLabel: {
    defaultMessage: "Deleting entries",
    id: "PTy6pP8KdK",
    description: "Label beside the count while translation memory entries are deleted in bulk",
  },
  bulkDeleteStopped: {
    defaultMessage:
      "{count, plural, one {Stopped after deleting # entry} other {Stopped after deleting # entries}}",
    id: "4bM86kEWgk",
    description: "Toast after a bulk translation memory delete is stopped part way",
  },
  bulkDeleteFailed: {
    defaultMessage: "Unable to delete the selected entries.",
    id: "XTuALgEqF+",
    description: "Error shown when bulk translation memory delete fails",
  },
  bulkApproved: {
    defaultMessage: "{count, plural, one {Approved # entry} other {Approved # entries}}",
    id: "jdB1QCPixr",
    description: "Toast after approving translation memory entries",
  },
  bulkRejected: {
    defaultMessage: "{count, plural, one {Rejected # entry} other {Rejected # entries}}",
    id: "hInJax4uyv",
    description: "Toast after rejecting translation memory entries",
  },
  bulkDeleted: {
    defaultMessage: "{count, plural, one {Deleted # entry} other {Deleted # entries}}",
    id: "tcR6O6Wybu",
    description: "Toast after deleting translation memory entries",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "+H/71gbTfh",
    description: "Button that clears translation memory entry filters",
  },
  removeChipAriaLabel: {
    defaultMessage: "Remove {label} filter",
    id: "oiv9XDlV5Q",
    description: "Accessible label for removing an active translation memory entry filter chip",
  },
  chipSearch: {
    defaultMessage: "Search: {value}",
    id: "or4mLWN3nr",
    description: "Chip label for the active translation memory entry search",
  },
  chipSourceLocale: {
    defaultMessage: "Source: {value}",
    id: "Wlx+O8qTTn",
    description: "Chip label for the active source locale filter",
  },
  chipTargetLocale: {
    defaultMessage: "Target: {value}",
    id: "oJhe7yX8oA",
    description: "Chip label for the active target locale filter",
  },
  chipReviewStatus: {
    defaultMessage: "Review: {value}",
    id: "1jAp3L0qGd",
    description: "Chip label for the active review status filter",
  },
  chipOrigin: {
    defaultMessage: "Origin: {value}",
    id: "jJ0I/EZEoA",
    description: "Chip label for the active origin filter",
  },
  chipProvider: {
    defaultMessage: "Provider: {value}",
    id: "kDiXBdNQE9",
    description: "Chip label for the active provider filter",
  },
  chipCreator: {
    defaultMessage: "Creator: {value}",
    id: "CALKqH15lR",
    description: "Chip label for the active creator filter",
  },
  chipModifiedFrom: {
    defaultMessage: "From {value}",
    id: "RUxqjtA9CF",
    description: "Chip label for the modified-from filter",
  },
  chipModifiedTo: {
    defaultMessage: "To {value}",
    id: "kQdK+U9dBZ",
    description: "Chip label for the modified-to filter",
  },
  chipImportBatch: {
    defaultMessage: "Batch: {value}",
    id: "VG/iXFDz5w",
    description: "Chip label for the active import batch filter",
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
  error: {
    defaultMessage: "Unable to load entries.",
    id: "zY3jTIX8o6",
    description: "Error state when translation memory entries fail to load",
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
  localePair: {
    defaultMessage: "{sourceLocale} → {targetLocale}",
    id: "xj2EXXNNqx",
    description: "Locale pair shown on a translation memory entry row",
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
  invalidCursor: {
    defaultMessage: "That page is no longer valid. Showing the first page.",
    id: "3xXiVgOezJ",
    description: "Status announced when a translation memory entry cursor can no longer be used",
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
  reviewTabsLabel: {
    defaultMessage: "Review state",
    id: "Fmk1xIlDfO",
    description:
      "Accessible label for the All, Drafts and Rejected tabs above the translation memory entries",
  },
  reviewTabAll: {
    defaultMessage: "All",
    id: "yUuioWk5fG",
    description: "Tab that shows translation memory entries in every review state",
  },
  reviewTabDrafts: {
    defaultMessage: "Drafts · {count}",
    id: "VQkHrkX7dY",
    description: "Tab that shows draft translation memory entries, with how many there are",
  },
  reviewTabRejected: {
    defaultMessage: "Rejected · {count}",
    id: "UUVsiR1kfI",
    description: "Tab that shows rejected translation memory entries, with how many there are",
  },
  selectionBarLabel: {
    defaultMessage: "Selected entries",
    id: "V7GQwcFUi7",
    description: "Accessible label for the bar of actions on selected translation memory entries",
  },
  allVisibleSelected: {
    defaultMessage:
      "{count, plural, one {# entry on this page is selected.} other {All # entries on this page are selected.}}",
    id: "jdiydyrQyA",
    description: "Selection bar text when every entry on the current page is selected",
  },
  allMatchingSelected: {
    defaultMessage:
      "{count, plural, one {The # matching entry is selected.} other {All # matching entries are selected.}}",
    id: "OoppXwOl0X",
    description:
      "Selection bar text when every entry matching the filters is selected, across all pages",
  },
  selectAllMatching: {
    defaultMessage:
      "{count, plural, one {Select the # matching entry} other {Select all # matching entries}}",
    id: "DnqfDb9lTE",
    description:
      "Link that extends the selection from this page to every entry matching the filters",
  },
  deleteSelectedCount: {
    defaultMessage: "{count, plural, one {Delete # entry} other {Delete # entries}}",
    id: "YYsrXWqXJs",
    description: "Button that deletes the selected translation memory entries",
  },
  confirmBulkDeleteMatchingBody: {
    defaultMessage:
      "{count, plural, one {This permanently deletes the entry that matches your filters, including on other pages. This can't be undone.} other {This permanently deletes all # entries that match your filters, including on other pages. This can't be undone.}}",
    id: "UFQ8BLL7n4",
    description:
      "Body of the dialog that confirms deleting every translation memory entry matching the filters",
  },
  confirmCleanupRejectedBody: {
    defaultMessage:
      "{count, plural, one {This permanently deletes the rejected entry in this memory. This can't be undone.} other {This permanently deletes all # rejected entries in this memory. This can't be undone.}}",
    id: "xAEMUwNnxk",
    description:
      "Body of the dialog that confirms deleting every rejected translation memory entry",
  },
  confirmCleanupSameAsSourceBody: {
    defaultMessage:
      "{count, plural, one {This permanently deletes the entry whose translation is the same as its source. This can't be undone.} other {This permanently deletes all # entries whose translation is the same as their source. This can't be undone.}}",
    id: "8CTsK3umIp",
    description:
      "Body of the dialog that confirms deleting translation memory entries that copy their source text",
  },
  deletePreviewPair: {
    defaultMessage: "{sourceText} → {targetText}",
    id: "/SGrzu5HsB",
    description:
      "One selected translation memory entry listed in the delete dialog, source then translation",
  },
  deletePreviewMore: {
    defaultMessage: "{count, plural, one {and # more} other {and # more}}",
    id: "B6wKIGi8ZU",
    description: "How many more selected entries the delete dialog does not list",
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
  showingCount: {
    defaultMessage:
      "Showing {shown} of {total, plural, one {# matching entry} other {# matching entries}}",
    id: "YOh+BFQwr3",
    description:
      "Footer of the translation memory entry list with how many entries this page shows",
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
  bulkReturningToDraft: {
    defaultMessage: "Returning entries to draft",
    id: "XPIZqEO1jj",
    description:
      "Label beside the count while translation memory entries are sent back to draft in bulk",
  },
  bulkReturnedToDraft: {
    defaultMessage:
      "{count, plural, one {Returned # entry to draft} other {Returned # entries to draft}}",
    id: "CawJip/lh8",
    description: "Toast after sending translation memory entries back to draft",
  },
  deleteScope: {
    defaultMessage: "{count, number} selected · from {total, number} matching · {locales}",
    id: "2JH/G2FzWU",
    description:
      "Line in the delete dialog: how many entries are selected, how many match the filters, and their locales",
  },
  deleteScopeWholeMemory: {
    defaultMessage: "{count, number} selected · from {total, number} in this memory · {locales}",
    id: "+IBILxzKJ7",
    description:
      "Line in the delete dialog of a clean up: how many entries it takes, how many the memory holds, and their locales",
  },
  deleteScopeAllLocales: {
    defaultMessage: "every locale",
    id: "XRHWke/njr",
    description: "Part of a line in the delete dialog, when the entries can have any locale",
  },
  deleteScopeSourceLocale: {
    defaultMessage: "from {locale}",
    id: "fCxrK2NgBm",
    description: "Part of a line in the delete dialog, when only the source locale is filtered",
  },
  deleteScopeTargetLocale: {
    defaultMessage: "to {locale}",
    id: "WoUTRJJfdW",
    description: "Part of a line in the delete dialog, when only the target locale is filtered",
  },
  deleteScopeManyPairs: {
    defaultMessage: "{count, plural, one {# locale pair} other {# locale pairs}}",
    id: "o9itBnKoZN",
    description:
      "Part of a line in the delete dialog, when the selected entries have several pairs of locales",
  },
  deleteExportHint: {
    defaultMessage: "Want a copy? Export the selected entries first.",
    id: "1bXubWKojv",
    description:
      "Shown beside the export button in the dialog that deletes translation memory entries",
  },
});
