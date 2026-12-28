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

export const fileProgressBarMessages = defineMessages({
  label: {
    defaultMessage: "File progress",
    id: "Su3JzAv0JL",
    description:
      "Name of the group of numbers about the open file, in the bar at the bottom of the content editor",
  },
  approvedShare: {
    defaultMessage: "Approved",
    id: "HyX6dQIZnr",
    description:
      "Name of the small progress bar that shows how much of the open file is approved, for screen readers",
  },
  percentApproved: {
    defaultMessage: "{percent} approved",
    id: "BpRJHYtFt/",
    description:
      "Tooltip on the percent of the open file in the bottom bar. {percent} includes the percent sign.",
  },
  wordsLeft: {
    defaultMessage: "{shown} {count, plural, one {word} other {words}} left",
    id: "Baw8avH3Xl",
    description:
      "Source words of the open file that are not approved yet, in the bottom bar. {shown} is the number, shortened when it is large, such as 1.3K.",
  },
  wordsLeftExact: {
    defaultMessage: "{count, plural, one {# word} other {# words}} not approved yet",
    id: "qZwSLn1Vj5",
    description: "Tooltip on the words left in the open file, with the exact number",
  },
  untranslated: {
    defaultMessage: "Untranslated",
    id: "Dug4ECs2lm",
    description:
      "Name beside the number of strings without a translation in the open file. Press it to show only those strings.",
  },
  needsReview: {
    defaultMessage: "Needs review",
    id: "pG28tWYRKa",
    description:
      "Name beside the number of translated strings that are not approved yet. Press it to show only those strings.",
  },
  approved: {
    defaultMessage: "Approved",
    id: "zpaOPnOpXi",
    description:
      "Name beside the number of approved strings in the open file. Press it to show only those strings.",
  },
  qaIssues: {
    defaultMessage: "QA issues",
    id: "bEAvf8sWAZ",
    description:
      "Name beside the number of strings with QA issues in the open file. Press it to show only those strings.",
  },
  openQueries: {
    defaultMessage: "Open queries",
    id: "32KxpY64Zq",
    description:
      "Name beside the number of strings with open queries in the open file. Press it to show only those strings.",
  },
  exactCount: {
    defaultMessage: "{name}: {count, plural, one {# string} other {# strings}}",
    id: "vQK2hd2/+/",
    description:
      "Tooltip on a number in the bottom bar. {name} is what is counted, such as Needs review.",
  },
});
