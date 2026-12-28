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

export const memoryEntryToolbarMessages = defineMessages({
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
  sourceLocaleLabel: {
    defaultMessage: "Source language",
    id: "8CVDiBpzvZ",
    description: "Label for the source locale filter",
  },
  targetLocaleLabel: {
    defaultMessage: "Target language",
    id: "nLdBzEtIjT",
    description: "Label for the target locale filter",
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
  importBatchValue: {
    defaultMessage: "Import {id}",
    id: "XB/3fDTH5A",
    description: "Active filter for the entries of one import. id is the start of its ID",
  },
  formerMember: {
    defaultMessage: "Former member",
    id: "abDxZCmd7q",
    description: "Creator filter value for someone who left the workspace",
  },
  targetTextLabel: {
    defaultMessage: "Translation",
    id: "x77pL/B04w",
    description: "Filter menu field whose only option is Same as source",
  },
  importBatchLabel: {
    defaultMessage: "Import batch",
    id: "3Gmldz+Qzp",
    description: "Label for the import batch filter",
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
  sortSource: {
    defaultMessage: "Source",
    id: "BCfYXKMeo1",
    description: "Sort option for translation memory entry source text",
  },
  sortTranslation: {
    defaultMessage: "Translation",
    id: "o56huf4DgA",
    description: "Sort option for translation memory entry translated text",
  },
  sortReview: {
    defaultMessage: "Review",
    id: "TXF/C1anrD",
    description: "Sort option for translation memory entry review state, drafts first",
  },
  sortUsed: {
    defaultMessage: "Used",
    id: "umg8J+RDu8",
    description: "Sort option for how many times a translation memory entry was suggested",
  },
  chipSameAsSource: {
    defaultMessage: "Same as source",
    id: "0yPPbm/1Fr",
    description: "Chip label for the same-as-source cleanup filter",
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
  reviewTabApproved: {
    defaultMessage: "Approved",
    id: "aXHtAAiYW+",
    description: "View that shows approved translation memory entries",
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
  usageLabel: {
    defaultMessage: "Usage",
    id: "7tbwVLlvJ4",
    description: "Filter menu field for how much translation memory entries are used",
  },
  neverSuggested: {
    defaultMessage: "Never suggested in the last 6 months",
    id: "rfVKlXrPhH",
    description:
      "Filter option for translation memory entries that nobody was offered for six months",
  },
  neverSuggestedFrom: {
    defaultMessage:
      "“Never suggested in the last 6 months” works from {from}. Suggestions are counted since {since}.",
    id: "m9tG9oQJ0m",
    description:
      "Shown in place of the unused filter while there is less than six months of usage data. The values are dates.",
  },
  neverSuggestedNotCounted: {
    defaultMessage:
      "No suggestion has been counted yet. You can find unused entries 6 months after the first one.",
    id: "k1y59WkWg8",
    description: "Shown in place of the unused filter before any suggestion was counted",
  },
});
