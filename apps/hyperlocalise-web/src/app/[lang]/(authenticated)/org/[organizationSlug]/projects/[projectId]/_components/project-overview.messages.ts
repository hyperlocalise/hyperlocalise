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

export const projectOverviewMessages = defineMessages({
  // Word progress
  wordProgress: {
    defaultMessage: "Word progress",
    id: "J3vJiYwYld",
    description: "Heading for project-wide word progress on the project overview",
  },
  viewReport: {
    defaultMessage: "View report",
    id: "qoAZS3NDNL",
    description: "Link from project word progress to the project report",
  },
  percentValue: {
    defaultMessage: "{percent}%",
    id: "726MwX5CKZ",
    description: "Whole percent shown in the middle of the word progress ring",
  },
  translatedLower: {
    defaultMessage: "translated",
    id: "f8TNQzgJyf",
    description: "Caption under the percent in the word progress ring",
  },
  percentTranslated: {
    defaultMessage: "{percent}% translated",
    id: "fCFvSozIGZ",
    description: "Compact word progress heading on narrow screens",
  },
  legendApproved: {
    defaultMessage: "Approved",
    id: "TxENI7Pz2b",
    description: "Word progress legend: approved words",
  },
  legendAwaitingReview: {
    defaultMessage: "Awaiting review",
    id: "kbkxhnZvuT",
    description: "Word progress legend: translated words not yet approved",
  },
  legendUntranslated: {
    defaultMessage: "Untranslated",
    id: "j2q1iMIlRO",
    description: "Word progress legend: words with no translation",
  },
  wordProgressWaiting: {
    defaultMessage: "Waiting for language data",
    id: "bmEm4mCUss",
    description: "Word progress placeholder when language progress failed to load",
  },
  wordProgressRefreshing: {
    defaultMessage: "Refreshing language data…",
    id: "Al7vwTkC3g",
    description: "Word progress placeholder while language progress reloads",
  },
  wordProgressSummary: {
    defaultMessage:
      "{approved, number} approved, {awaiting, number} awaiting review, {untranslated, number} untranslated words",
    id: "fjdXrAMZnM",
    description: "Accessible summary of the compact word progress bar",
  },
  compactApproved: {
    defaultMessage: "{count} approved",
    id: "AXp/4p6DPb",
    description: "Compact word progress legend: approved words",
  },
  compactInReview: {
    defaultMessage: "{count} in review",
    id: "JnGoIYXjc7",
    description: "Compact word progress legend: words awaiting review",
  },
  compactLeft: {
    defaultMessage: "{count} left",
    id: "ECc3zMKzJ5",
    description: "Compact word progress legend: untranslated words",
  },
});
