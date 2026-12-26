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

export const deleteMemoryEntriesDialogMessages = defineMessages({
  confirmBulkDeleteTitle: {
    defaultMessage: "{count, plural, one {Delete # entry?} other {Delete # entries?}}",
    id: "3sLfmIRDwi",
    description: "Title of the dialog that confirms deleting translation memory entries",
  },
  confirmBulkDeleteBody: {
    defaultMessage:
      "{count, plural, one {This deletes the selected entry from this memory.} other {This deletes the # selected entries from this memory.}}",
    id: "nes8NU1alh",
    description: "Body of the dialog that confirms deleting selected translation memory entries",
  },
  confirmBulkDeleteMatchingBody: {
    defaultMessage:
      "{count, plural, one {This deletes the entry that matches your filters, including on other pages.} other {This deletes all # entries that match your filters, including on other pages.}}",
    id: "aB8gmEt3Ec",
    description:
      "Body of the dialog that confirms deleting every translation memory entry matching the filters",
  },
  confirmCleanupRejectedBody: {
    defaultMessage:
      "{count, plural, one {This deletes the rejected entry in this memory.} other {This deletes all # rejected entries in this memory.}}",
    id: "nxrqwM9I7z",
    description:
      "Body of the dialog that confirms deleting every rejected translation memory entry",
  },
  confirmCleanupSameAsSourceBody: {
    defaultMessage:
      "{count, plural, one {This deletes the entry whose translation is the same as its source.} other {This deletes all # entries whose translation is the same as their source.}}",
    id: "cDrPuvCDRm",
    description:
      "Body of the dialog that confirms deleting translation memory entries that copy their source text",
  },
  confirmBulkDeleteAction: {
    defaultMessage: "{count, plural, one {Delete # entry} other {Delete # entries}}",
    id: "bMfn0cSAQM",
    description: "Button that confirms deleting translation memory entries",
  },
  deletePreviewMore: {
    defaultMessage: "{count, plural, one {and # more} other {and # more}}",
    id: "B6wKIGi8ZU",
    description: "How many more selected entries the delete dialog does not list",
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
    defaultMessage: "every language",
    id: "Xek3rzOQVj",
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
    defaultMessage: "{count, plural, one {# language pair} other {# language pairs}}",
    id: "aoNEZvb/pe",
    description:
      "Part of a line in the delete dialog, when the selected entries have several pairs of locales",
  },
  deleteExportHint: {
    defaultMessage: "You can't undo this. To keep a copy, export the selected entries first.",
    id: "CO9lOFBBw0",
    description:
      "Warning in the dialog that deletes translation memory entries, which also has an export button",
  },
  exportSelected: {
    defaultMessage: "Export selected",
    id: "nyshrvSiK1",
    description: "Opens the dialog that exports the selected translation memory entries",
  },
  localePair: {
    defaultMessage: "{sourceLocale} → {targetLocale}",
    id: "xj2EXXNNqx",
    description: "Locale pair shown on a translation memory entry row",
  },
  bulkDeletingLabel: {
    defaultMessage: "Deleting entries",
    id: "PTy6pP8KdK",
    description: "Label beside the count while translation memory entries are deleted in bulk",
  },
  bulkDeletingHint: {
    defaultMessage:
      "Entries are deleted in batches. If you stop, entries already deleted stay deleted.",
    id: "6fDvjAhTr8",
    description: "Shown in the delete dialog while a bulk translation memory delete is running",
  },
});
