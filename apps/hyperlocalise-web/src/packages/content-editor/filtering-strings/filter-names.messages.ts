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

export const filterNameMessages = defineMessages({
  filterQueueAria: {
    defaultMessage: "Filter queue",
    id: "qSH0vWKsTL",
    description: "Accessible label for the queue filter button",
  },
  filterAll: {
    defaultMessage: "Show all",
    id: "aggh0s0fXQ",
    description: "CAT queue filter option showing every segment in file order",
  },
  filterUntranslated: {
    defaultMessage: "Untranslated",
    id: "Kdyh8ZKnlc",
    description: "CAT queue filter option for segments without a target translation",
  },
  filterNeedsReview: {
    defaultMessage: "Not approved",
    id: "rH4ldF4MqE",
    description: "CAT queue filter option for translated segments awaiting review",
  },
  filterReviewed: {
    defaultMessage: "Approved",
    id: "F6X8Sh27Q0",
    description: "CAT queue filter option for approved segments",
  },
  filterHasIssues: {
    defaultMessage: "With unresolved issues",
    id: "beHJ/K7bHj",
    description: "CAT queue filter option for segments with open issue comments",
  },
  filterSkipped: {
    defaultMessage: "Skipped",
    id: "75tLVTlfqV",
    description: "CAT queue filter option for skipped segments",
  },
  filterHidden: {
    defaultMessage: "Hidden",
    id: "FEprezMr/U",
    description: "CAT queue filter option for hidden source strings",
  },
  filterNotHidden: {
    defaultMessage: "Not hidden",
    id: "lhCQmBN6w4",
    description: "CAT queue filter option that excludes hidden source strings",
  },
  filterUnsaved: {
    defaultMessage: "Unsaved translations",
    id: "HxWBdm4nhz",
    description: "CAT queue filter option for segments with unsaved drafts in this session",
  },
  filterQaIssues: {
    defaultMessage: "QA issues",
    id: "a8SQvqjTx9",
    description: "CAT queue filter option for Crowdin strings with QA issues",
  },
  filterMachineTranslated: {
    defaultMessage: "Pre-translated",
    id: "IVW+tJJfb8",
    description: "CAT queue filter option for Crowdin pre-translated strings",
  },
  filterOrigin: {
    defaultMessage: "Text from",
    id: "8KajkZaGcf",
    description:
      "CAT queue filter: narrows strings by who wrote the translation's text. The value follows it, such as AI, Translation memory or Person",
  },
  filterTranslatedBy: {
    defaultMessage: "Translated by",
    id: "BlfMJIRMLW",
    description:
      "CAT queue filter: narrows strings to those whose current translation a chosen workspace member, the AI agent, or a job wrote",
  },
  filterSourceChanged: {
    defaultMessage: "Source changed",
    id: "KMpfocoJBP",
    description:
      "CAT queue filter option for translations whose source text changed after they were written or approved",
  },
  filterSourceReview: {
    defaultMessage: "Source to review",
    id: "JpDBvIi5Nz",
    description:
      "Content Editor queue filter option for strings whose source text waits for approval before translation",
  },
  filterChangedSinceSync: {
    defaultMessage: "New or changed since last sync",
    id: "4JkCpcKYhX",
    description:
      "CAT queue filter option for source strings that the last repository sync, or the last file upload, added or changed",
  },
  filterWithComments: {
    defaultMessage: "With comments",
    id: "DU3T9+E0+x",
    description: "CAT queue filter option for Crowdin strings that have comments",
  },
  sortQueueAria: {
    defaultMessage: "Sort queue",
    id: "F9y826AvJs",
    description: "Accessible label for the CAT queue sort menu",
  },
  sortFileOrder: {
    defaultMessage: "File order",
    id: "O3nJ0XBCbB",
    description: "CAT queue sort option that keeps file or key order",
  },
  sortFileOrderDesc: {
    defaultMessage: "Reverse file order",
    id: "D+vGmRxuAS",
    description: "CAT queue sort option that reverses file or key order",
  },
  sortUntranslatedFirst: {
    defaultMessage: "Untranslated first",
    id: "UWZ1G1FSvB",
    description: "CAT queue sort option that shows untranslated segments first",
  },
  sortKeyAsc: {
    defaultMessage: "Key (A–Z)",
    id: "o+QO1B+mRZ",
    description: "CAT queue sort option that sorts segments alphabetically by key A to Z",
  },
  sortKeyDesc: {
    defaultMessage: "Key (Z–A)",
    id: "7Hk6eE87HQ",
    description: "CAT queue sort option that sorts segments reverse-alphabetically by key Z to A",
  },
  sortSourceLengthAsc: {
    defaultMessage: "Shortest source first",
    id: "VyJLrxojwW",
    description: "CAT queue sort option that sorts segments by shortest source text first",
  },
  sortSourceLengthDesc: {
    defaultMessage: "Longest source first",
    id: "t4TOC8ol6C",
    description: "CAT queue sort option that sorts segments by longest source text first",
  },
  sortSourceTextAsc: {
    defaultMessage: "Source (A–Z)",
    id: "6oBq/H1VAV",
    description: "CAT queue sort option that sorts segments alphabetically by source text A to Z",
  },
  sortSourceTextDesc: {
    defaultMessage: "Source (Z–A)",
    id: "6We1HU67af",
    description:
      "CAT queue sort option that sorts segments reverse-alphabetically by source text Z to A",
  },
  sortTargetTextAsc: {
    defaultMessage: "Translation (A–Z)",
    id: "UX0uDNdXDO",
    description: "CAT queue sort option that sorts segments alphabetically by translation A to Z",
  },
  sortTargetTextDesc: {
    defaultMessage: "Translation (Z–A)",
    id: "GMKAgyhEW1",
    description:
      "CAT queue sort option that sorts segments reverse-alphabetically by translation Z to A",
  },
  sortTargetLengthAsc: {
    defaultMessage: "Shortest translation first",
    id: "99CCHywYIE",
    description: "CAT queue sort option that sorts segments by shortest translation first",
  },
  sortTargetLengthDesc: {
    defaultMessage: "Longest translation first",
    id: "y3MXwKkcGd",
    description: "CAT queue sort option that sorts segments by longest translation first",
  },
  sortInlineTagsDesc: {
    defaultMessage: "Most inline tags first",
    id: "Iia5X5n0Fi",
    description:
      "CAT queue sort option that puts the segments with the most tags in their source text, such as <b>, first",
  },
  sortInlineTagsAsc: {
    defaultMessage: "Fewest inline tags first",
    id: "JjW+MKZJyV",
    description:
      "CAT queue sort option that puts the segments with the fewest tags in their source text, such as <b>, first",
  },
  sortUpdatedDesc: {
    defaultMessage: "Recently updated",
    id: "xhbua3jYsa",
    description: "CAT queue sort option that sorts segments by most recently updated first",
  },
  sortUpdatedAsc: {
    defaultMessage: "Oldest updated",
    id: "ZtF4h9/ZA5",
    description: "CAT queue sort option that sorts segments by least recently updated first",
  },
  sortCreatedDesc: {
    defaultMessage: "Newest added",
    id: "juzRruFWDX",
    description: "CAT queue sort option that sorts segments by most recently created first",
  },
  sortCreatedAsc: {
    defaultMessage: "Oldest added",
    id: "vvkHMGcoso",
    description: "CAT queue sort option that sorts segments by earliest created first",
  },
  sortQaIssuesDesc: {
    defaultMessage: "Most QA issues",
    id: "flSad6ZP2u",
    description: "CAT queue sort option that sorts segments by open QA issue count descending",
  },
});
